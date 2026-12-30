import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { newGame, applyCommand, viewFor, RuleError, SCENARIOS } from './engine.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Cryptographically random [0,1) for shuffles and dice.
function rng() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

function code() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += letters[Math.floor(rng() * letters.length)];
  return s;
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const isSolo = (game: any) => !!game.us_player && game.us_player === game.de_player;

// A solo test game stores both sides' views in one row, since one person plays both.
function soloView(state: any) {
  return { solo: true, US: viewFor(state, 'US'), DE: viewFor(state, 'DE') };
}

async function writeViews(game: any, state: any) {
  const rows = [];
  if (isSolo(game)) rows.push({ game_id: game.id, user_id: game.us_player, side: 'SOLO', view: soloView(state), updated_at: new Date().toISOString() });
  else {
  if (game.us_player) rows.push({ game_id: game.id, user_id: game.us_player, side: 'US', view: viewFor(state, 'US'), updated_at: new Date().toISOString() });
  if (game.de_player) rows.push({ game_id: game.id, user_id: game.de_player, side: 'DE', view: viewFor(state, 'DE'), updated_at: new Date().toISOString() });
  }
  const { error } = await admin.from('game_views').upsert(rows);
  if (error) throw error;
  const { error: e2 } = await admin
    .from('games')
    .update({
      status: state.winner ? 'over' : 'active',
      winner: state.winner,
      active_side: state.phase === 'bid' ? null : state.active,
      phase: state.phase,
      round: state.round,
      updated_at: new Date().toISOString(),
    })
    .eq('id', game.id);
  if (e2) throw e2;
}

// ---------------------------------------------------------------- turn alerts
// The signing key lives in app_secrets, a table only this server can read.
let vapidReady: Promise<boolean> | null = null;
function setupPush() {
  if (!vapidReady) vapidReady = (async () => {
    const { data } = await admin.from('app_secrets').select('name, value');
    const v = Object.fromEntries((data || []).map((r: any) => [r.name, r.value]));
    if (!v.vapid_public || !v.vapid_private) return false;
    webpush.setVapidDetails(v.vapid_subject || 'https://riley-board-games.netlify.app', v.vapid_public, v.vapid_private);
    return true;
  })().catch(() => false);
  return vapidReady;
}

async function pushTo(userId: string, payload: Record<string, unknown>) {
  if (!(await setupPush())) return;
  const { data: subs } = await admin.from('push_subs').select('endpoint, sub').eq('user_id', userId);
  await Promise.all((subs || []).map(async (s: any) => {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
    } catch (e: any) {
      // The device unsubscribed or the subscription expired: forget it.
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
      else console.error('push failed', e?.statusCode, e?.body || e?.message);
    }
  }));
}

const SIDE_LABEL: Record<string, string> = { US: 'US', DE: 'Germany' };
const needsMove = (st: any, side: string) => !st.winner && ((st.phase === 'bid' && !st.bids[side]) || (st.phase === 'turn' && st.active === side));

// After a move, tell the other player when it has just become their move, or the battle has ended.
function turnAlerts(game: any, before: any, after: any, actorId: string) {
  const jobs: Promise<void>[] = [];
  for (const side of ['US', 'DE']) {
    const uid = side === 'US' ? game.us_player : game.de_player;
    if (!uid || uid === actorId) continue;
    const oppName = (side === 'US' ? game.de_name : game.us_name) || SIDE_LABEL[side === 'US' ? 'DE' : 'US'];
    const url = `./#game/${game.id}`;
    if (after.winner && !before.winner) {
      jobs.push(pushTo(uid, { title: after.winner === side ? 'Undaunted: victory!' : 'Undaunted: defeat', body: `${after.winReason || ''} Against ${oppName}.`.trim(), url, tag: 'game-' + game.id }));
    } else if (needsMove(after, side) && !needsMove(before, side)) {
      const body = after.phase === 'bid'
        ? `Round ${after.round}: choose your initiative card against ${oppName}.`
        : `Your turn against ${oppName}. Round ${after.round}.`;
      jobs.push(pushTo(uid, { title: 'Undaunted: your move', body, url, tag: 'game-' + game.id }));
    }
  }
  if (!jobs.length) return;
  const all = Promise.all(jobs).then(() => {}).catch((e) => console.error(e));
  // Send in the background so the move itself is not slowed down.
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && rt.waitUntil) rt.waitUntil(all);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // No logins: the page sends the id of the player picked on the home page.
    const body = await req.json();
    const op = body.op;
    const pid = String(body.player || '');
    const { data: pl } = /^[0-9a-f-]{36}$/i.test(pid) ? await admin.from('players').select('id, name').eq('id', pid).maybeSingle() : { data: null };
    if (!pl) return json({ error: 'Pick your name on the home page first.' }, 401);
    const user = { id: pl.id as string };
    const displayName = pl.name as string;

    if (op === 'pushsub') {
      const sub = body.sub;
      if (!sub || typeof sub.endpoint !== 'string') return json({ error: 'Missing subscription.' }, 400);
      const { error } = await admin.from('push_subs').upsert({ endpoint: sub.endpoint, user_id: user.id, sub });
      if (error) throw error;
      return json({ ok: true });
    }
    if (op === 'pushoff') {
      await admin.from('push_subs').delete().eq('endpoint', String(body.endpoint || ''));
      return json({ ok: true });
    }

    if (op === 'create') {
      const scenario = Number(body.scenario);
      if (!SCENARIOS[scenario as keyof typeof SCENARIOS]) return json({ error: 'That scenario is not available yet.' }, 400);
      const side = body.side === 'DE' ? 'DE' : 'US';
      if (body.solo) {
        // Test game: the same account plays both sides, and it starts right away.
        const row: any = { code: code(), scenario, status: 'active', us_player: user.id, de_player: user.id, us_name: displayName + ' (US)', de_name: displayName + ' (Germany)' };
        const { data: g, error } = await admin.from('games').insert(row).select().single();
        if (error) throw error;
        const state = newGame(scenario, rng);
        const { error: e3 } = await admin.from('game_state').insert({ game_id: g.id, state, version: 0 });
        if (e3) throw e3;
        await writeViews(g, state);
        return json({ game: g });
      }
      // Invite a named player: they get a notification and an invite in their lobby.
      let opp: any = null;
      if (body.opponent) {
        const { data: o } = await admin.from('players').select('id, name').eq('id', String(body.opponent)).maybeSingle();
        if (!o) return json({ error: 'That player was not found.' }, 400);
        if (o.id === user.id) return json({ error: 'Pick someone else, or start a test game.' }, 400);
        opp = o;
      }
      for (let attempt = 0; attempt < 5; attempt++) {
        const row: any = { code: code(), scenario, status: 'waiting', invited_player: opp ? opp.id : null };
        if (side === 'US') { row.us_player = user.id; row.us_name = displayName; }
        else { row.de_player = user.id; row.de_name = displayName; }
        const { data, error } = await admin.from('games').insert(row).select().single();
        if (!error) {
          if (opp) {
            const sc = (SCENARIOS as any)[scenario];
            const job = pushTo(opp.id, { title: 'Undaunted: you have been challenged', body: `${displayName} challenges you to ${sc.name}. You would play ${side === 'US' ? 'Germany' : 'America'}. Tap to answer.`, url: './#undaunted', tag: 'invite-' + data.id });
            const rt = (globalThis as any).EdgeRuntime;
            if (rt && rt.waitUntil) rt.waitUntil(job.catch(() => {}));
          }
          return json({ game: data });
        }
        if (!String(error.message).includes('duplicate')) throw error;
      }
      return json({ error: 'Could not create a game code. Try again.' }, 500);
    }

    if (op === 'join') {
      const c = String(body.code || '').trim().toUpperCase();
      const { data: game } = body.gameId
        ? await admin.from('games').select('*').eq('id', String(body.gameId)).maybeSingle()
        : await admin.from('games').select('*').eq('code', c).maybeSingle();
      if (!game) return json({ error: 'That battle is no longer open.' }, 404);
      if (game.us_player === user.id || game.de_player === user.id) return json({ game });
      if (game.status !== 'waiting') return json({ error: 'That game already has two players.' }, 400);
      if (game.invited_player && game.invited_player !== user.id) return json({ error: 'That invite was for someone else.' }, 403);
      const patch: any = { status: 'active' };
      if (!game.us_player) { patch.us_player = user.id; patch.us_name = displayName; }
      else { patch.de_player = user.id; patch.de_name = displayName; }
      const { data: updated, error } = await admin.from('games').update(patch).eq('id', game.id).eq('status', 'waiting').select().single();
      if (error || !updated) return json({ error: 'Someone else just joined that game.' }, 409);
      const state = newGame(updated.scenario, rng);
      const { error: e3 } = await admin.from('game_state').insert({ game_id: updated.id, state, version: 0 });
      if (e3) throw e3;
      await writeViews(updated, state);
      turnAlerts(updated, { winner: null, phase: 'none', active: null, round: 0, bids: {} }, state, user.id);
      return json({ game: updated });
    }

    if (op === 'decline') {
      const { data: game } = await admin.from('games').select('*').eq('id', String(body.gameId)).maybeSingle();
      if (!game || game.status !== 'waiting' || game.invited_player !== user.id) return json({ error: 'That invite is no longer open.' }, 404);
      await admin.from('games').delete().eq('id', game.id);
      const host = game.us_player || game.de_player;
      const sc = (SCENARIOS as any)[game.scenario];
      const job = pushTo(host, { title: 'Undaunted: challenge declined', body: `${displayName} passed on ${sc ? sc.name : 'your battle'} for now.`, url: './#undaunted', tag: 'invite-' + game.id });
      const rt = (globalThis as any).EdgeRuntime;
      if (rt && rt.waitUntil) rt.waitUntil(job.catch(() => {}));
      return json({ ok: true });
    }

    if (op === 'act') {
      const { data: game } = await admin.from('games').select('*').eq('id', body.gameId).maybeSingle();
      if (!game) return json({ error: 'Game not found.' }, 404);
      const side = isSolo(game) && game.us_player === user.id ? (body.side === 'DE' ? 'DE' : 'US') : game.us_player === user.id ? 'US' : game.de_player === user.id ? 'DE' : null;
      if (!side) return json({ error: 'You are not in this game.' }, 403);
      for (let attempt = 0; attempt < 4; attempt++) {
        const { data: gs } = await admin.from('game_state').select('*').eq('game_id', game.id).single();
        if (!gs) return json({ error: 'This game has not started yet.' }, 400);
        const state = structuredClone(gs.state);
        const before = { winner: gs.state.winner, phase: gs.state.phase, active: gs.state.active, round: gs.state.round, bids: { ...gs.state.bids } };
        try {
          applyCommand(state, side, body.cmd, rng);
        } catch (e) {
          if (e instanceof RuleError) return json({ error: e.message }, 400);
          throw e;
        }
        const { data: saved, error } = await admin
          .from('game_state')
          .update({ state, version: gs.version + 1 })
          .eq('game_id', game.id)
          .eq('version', gs.version)
          .select('version');
        if (error) throw error;
        if (saved && saved.length) {
          await writeViews(game, state);
          turnAlerts(game, before, state, user.id);
          return json({ ok: true, view: isSolo(game) ? soloView(state) : viewFor(state, side) });
        }
      }
      return json({ error: 'The game was busy. Please try again.' }, 409);
    }

    if (op === 'resign') {
      const { data: game } = await admin.from('games').select('*').eq('id', body.gameId).maybeSingle();
      if (!game) return json({ error: 'Game not found.' }, 404);
      const side = isSolo(game) && game.us_player === user.id ? (body.side === 'DE' ? 'DE' : 'US') : game.us_player === user.id ? 'US' : game.de_player === user.id ? 'DE' : null;
      if (!side) return json({ error: 'You are not in this game.' }, 403);
      if (game.status === 'waiting') {
        await admin.from('games').delete().eq('id', game.id);
        return json({ ok: true });
      }
      const { data: gs } = await admin.from('game_state').select('*').eq('game_id', game.id).single();
      const state = gs.state;
      if (!state.winner) {
        state.winner = side === 'US' ? 'DE' : 'US';
        state.winReason = `${side === 'US' ? 'US' : 'Germany'} withdrew.`;
        state.phase = 'over';
        // Numbered like every other log entry, and a new seq, so open screens see the change and show the ending.
        state.logSeq = (state.logSeq || state.log.length) + 1;
        state.seq = (state.seq || 0) + 1;
        state.log.push({ n: state.logSeq, round: state.round, side, text: `${side === 'US' ? 'US' : 'Germany'} withdrew from the battle.`, q: state.seq, mv: [], withdrew: true });
        await admin.from('game_state').update({ state, version: gs.version + 1 }).eq('game_id', game.id);
        await writeViews(game, state);
      }
      return json({ ok: true });
    }

    if (op === 'delete') {
      // Allowed for test games, games nobody joined, and finished games, so a game in progress can't vanish on your opponent.
      const { data: game } = await admin.from('games').select('*').eq('id', body.gameId).maybeSingle();
      if (!game) return json({ error: 'Game not found.' }, 404);
      if (game.us_player !== user.id && game.de_player !== user.id) return json({ error: 'You are not in this game.' }, 403);
      if (!isSolo(game) && game.status === 'active') return json({ error: 'Withdraw from the game first, then you can delete it.' }, 400);
      const { error } = await admin.from('games').delete().eq('id', game.id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (op === 'history') {
      // The whole battle log: for watching a finished game again from the start, or for the luck graph mid-game.
      const { data: game } = await admin.from('games').select('*').eq('id', body.gameId).maybeSingle();
      if (!game) return json({ error: 'Game not found.' }, 404);
      if (game.us_player !== user.id && game.de_player !== user.id) return json({ error: 'You are not in this game.' }, 403);
      const { data: gs } = await admin.from('game_state').select('state').eq('game_id', game.id).single();
      if (!gs) return json({ error: 'Game not found.' }, 404);
      if (gs.state.winner || game.us_player === game.de_player) return json({ log: gs.state.log });
      // A battle still going: the record so far, with the cards the other side drew into their hand hidden
      // (the same thing each side's own view hides), for the luck graph.
      const side = game.us_player === user.id ? 'US' : 'DE';
      const log = gs.state.log.map((l: any) => (!l.mv || !l.mv.some((m: any) => m.s !== side && m.t === 'hand') ? l : { ...l, mv: l.mv.map((m: any) => (m.s !== side && m.t === 'hand' ? { s: m.s, f: m.f, t: m.t, c: null } : m)) }));
      return json({ log });
    }

    if (op === 'testpush') {
      const { count } = await admin.from('push_subs').select('endpoint', { count: 'exact', head: true }).eq('user_id', user.id);
      if (!count) return json({ error: 'This account has no devices with alerts on.' }, 400);
      await pushTo(user.id, { title: 'Undaunted: test alert', body: 'Turn alerts work on this device.', url: './', tag: 'test' });
      return json({ ok: true });
    }

    return json({ error: 'Unknown request.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'Server error: ' + (e as Error).message }, 500);
  }
});
