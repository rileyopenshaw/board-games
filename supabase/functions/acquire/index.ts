// Acquire game server. The page sends the id of the player picked on the home page (no logins).
// engine.js here must be an exact copy of site/acquire-engine.js.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { newGame, act, waitingOn, RuleError, CORP } from './engine.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function rng() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const later = (p: Promise<unknown>) => {
  const rt = (globalThis as any).EdgeRuntime;
  const job = p.catch((e) => console.error(e));
  if (rt && rt.waitUntil) rt.waitUntil(job);
};

// ---------------------------------------------------------------- turn alerts (same keys as the Undaunted server)
let vapidReady: Promise<boolean> | null = null;
function setupPush() {
  if (!vapidReady) vapidReady = (async () => {
    const { data } = await admin.from('app_secrets').select('name, value');
    const v = Object.fromEntries((data || []).map((r: any) => [r.name, r.value]));
    if (!v.vapid_public || !v.vapid_private) return false;
    webpush.setVapidDetails(v.vapid_subject || 'https://grumman-and-the-bean-games.netlify.app', v.vapid_public, v.vapid_private);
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
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
      else console.error('push failed', e?.statusCode, e?.body || e?.message);
    }
  }));
}

function decisionText(pub: any) {
  switch (pub.phase) {
    case 'dispose': return `Decide what to do with your ${CORP[pub.merge.current.corp].name} shares.`;
    case 'survivor': case 'defunct': return 'Your merger needs a decision.';
    default: return 'Your turn.';
  }
}

function alerts(g: any, before: any, pub: any, actor: string) {
  const url = `./#acq/${g.id}`, tag = 'acq-' + g.id;
  const jobs: Promise<void>[] = [];
  if (pub.phase === 'over' && before.phase !== 'over') {
    const names = pub.result.winners.map((s: number) => pub.seats[s].name).join(' and ');
    for (const pid of new Set(pub.seats.map((s: any) => s.pid))) if (pid !== actor) jobs.push(pushTo(pid as string, { title: 'Acquire: game over', body: `${names} won.`, url, tag }));
  } else {
    const w = waitingOn(pub), wb = waitingOn(before);
    const pid = w == null ? null : pub.seats[w].pid;
    if (pid && pid !== actor && (w !== wb || pub.phase !== before.phase)) jobs.push(pushTo(pid, { title: 'Acquire: your move', body: decisionText(pub), url, tag }));
  }
  if (jobs.length) later(Promise.all(jobs));
}

// ---------------------------------------------------------------- saving
async function begin(g: any, seats: { pid: string; name: string }[]) {
  const game = newGame(seats, rng);
  await admin.from('acq_secret').upsert({ game_id: g.id, bag: game.bag });
  await admin.from('acq_hands').upsert(game.hands.map((tiles: number[], seat: number) => ({ game_id: g.id, seat, pid: seats[seat].pid, tiles })));
  const { data, error } = await admin.from('acq_games').update({
    status: 'active', seats, pub: game.pub, waiting_pid: seats[waitingOn(game.pub)].pid, version: g.version + 1, updated_at: new Date().toISOString(),
  }).eq('id', g.id).eq('version', g.version).select().single();
  if (error || !data) throw new Error('Could not start the game. Try again.');
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const op = body.op;
    const pid = String(body.player || '');
    const { data: me } = /^[0-9a-f-]{36}$/i.test(pid) ? await admin.from('players').select('id, name').eq('id', pid).maybeSingle() : { data: null };
    if (!me) return json({ error: 'Pick your name on the home page first.' }, 401);

    if (op === 'create') {
      if (body.test) {
        // Test table: you sit in every seat, and it starts right away.
        const n = Math.max(2, Math.min(6, Number(body.test) || 3));
        const seats = [...Array(n)].map((_, i) => ({ pid: me.id, name: i ? `${me.name} ${i + 1}` : me.name }));
        const { data: g, error } = await admin.from('acq_games').insert({ host: me.id, test: true, invites: [{ pid: me.id, name: me.name, status: 'host' }], pids: [me.id] }).select().single();
        if (error) throw error;
        return json({ game: await begin(g, seats) });
      }
      const ids = [...new Set((body.invite || []).map(String))].filter((x) => x !== me.id);
      if (ids.length < 1 || ids.length > 5) return json({ error: 'Invite 1 to 5 friends.' }, 400);
      const { data: friends } = await admin.from('players').select('id, name').in('id', ids);
      if (!friends || friends.length !== ids.length) return json({ error: 'A player you picked was not found.' }, 400);
      const invites = [{ pid: me.id, name: me.name, status: 'host' }, ...friends.map((f: any) => ({ pid: f.id, name: f.name, status: 'invited' }))];
      const { data: g, error } = await admin.from('acq_games').insert({ host: me.id, invites, pids: invites.map((i) => i.pid) }).select().single();
      if (error) throw error;
      const others = friends.length > 1 ? ` with ${friends.length - 1} other${friends.length > 2 ? 's' : ''}` : '';
      later(Promise.all(friends.map((f: any) => pushTo(f.id, { title: 'Acquire: you are invited', body: `${me.name} invited you to a game of Acquire${others}. Tap to answer.`, url: './#acquire', tag: 'acqinv-' + g.id }))));
      return json({ game: g });
    }

    const { data: g } = await admin.from('acq_games').select('*').eq('id', String(body.gameId || '')).maybeSingle();
    if (!g) return json({ error: 'That game is gone.' }, 404);

    if (op === 'answer') {
      if (g.status !== 'waiting') return json({ error: 'That invite is no longer open.' }, 400);
      const inv = g.invites.find((i: any) => i.pid === me.id && i.status === 'invited');
      if (!inv) return json({ error: 'That invite is no longer open.' }, 400);
      inv.status = body.accept ? 'accepted' : 'declined';
      const { data: upd, error } = await admin.from('acq_games').update({ invites: g.invites, version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id).eq('version', g.version).select().single();
      if (error || !upd) return json({ error: 'Something changed. Try again.' }, 409);
      later(pushTo(g.host, { title: body.accept ? 'Acquire: invite accepted' : 'Acquire: invite declined', body: `${me.name} ${body.accept ? 'is in' : 'passed for now'}.`, url: './#acquire', tag: 'acqinv-' + g.id }));
      // Everyone has answered: start with whoever said yes, or call it off.
      if (!upd.invites.some((i: any) => i.status === 'invited')) {
        const yes = upd.invites.filter((i: any) => i.status === 'host' || i.status === 'accepted');
        if (yes.length >= 2) {
          const started = await begin(upd, yes.map((i: any) => ({ pid: i.pid, name: i.name })));
          alerts(started, { phase: 'none' }, started.pub, me.id);
          return json({ game: started });
        }
        await admin.from('acq_games').update({ status: 'cancelled' }).eq('id', g.id);
      }
      return json({ game: upd });
    }

    if (op === 'start') {
      // The host starts with whoever has accepted so far.
      if (g.host !== me.id || g.status !== 'waiting') return json({ error: 'Only the host can start this game.' }, 403);
      const yes = g.invites.filter((i: any) => i.status === 'host' || i.status === 'accepted');
      if (yes.length < 2) return json({ error: 'Wait for at least one friend to accept.' }, 400);
      const started = await begin(g, yes.map((i: any) => ({ pid: i.pid, name: i.name })));
      alerts(started, { phase: 'none' }, started.pub, me.id);
      return json({ game: started });
    }

    if (op === 'delete') {
      if (g.host !== me.id && !(g.status === 'waiting' && g.pids.includes(me.id))) return json({ error: 'Only the host can remove this game.' }, 403);
      await admin.from('acq_games').delete().eq('id', g.id);
      return json({ ok: true });
    }

    if (op === 'act') {
      if (g.status !== 'active') return json({ error: 'This game is not being played.' }, 400);
      for (let attempt = 0; attempt < 4; attempt++) {
        const { data: cur } = await admin.from('acq_games').select('*').eq('id', g.id).single();
        const [{ data: sec }, { data: hrows }] = await Promise.all([
          admin.from('acq_secret').select('bag, undo').eq('game_id', g.id).single(),
          admin.from('acq_hands').select('seat, tiles').eq('game_id', g.id),
        ]);
        const hands: number[][] = [];
        for (const h of hrows || []) hands[h.seat] = h.tiles;
        const pub = structuredClone(cur.pub), before = cur.pub;
        delete pub.undoBy; // any new move ends the chance to take back the last one
        const game = { pub, hands: hands.map((h) => [...(h || [])]), bag: [...sec!.bag] };
        // A whole turn arrives at once (nothing is shown to the others until it is locked in).
        const cmds = Array.isArray(body.cmds) ? body.cmds : [body.cmd || {}];
        if (!cmds.length || cmds.length > 40) return json({ error: 'Nothing to play.' }, 400);
        try {
          for (const cmd of cmds) {
            const seat = waitingOn(pub);
            if (seat == null || pub.seats[seat].pid !== me.id) return json({ error: 'It is not your move.' }, 403);
            act(game, seat, cmd || {});
          }
        } catch (e) {
          if (e instanceof RuleError) return json({ error: e.message }, 400);
          throw e;
        }
        const w = waitingOn(pub);
        // Sending a merger mid turn hands it to other shareholders. Keep the table as it stood before, so the
        // sender can take it back until one of them makes their move.
        const turnSeat = pub.turn, actor = pub.seats[turnSeat];
        const lock = pub.phase !== 'over' && w != null && pub.seats[w].pid !== me.id && actor && actor.pid === me.id;
        if (lock) pub.undoBy = turnSeat;
        const undo = lock ? { pid: me.id, version: cur.version + 1, pub: before, hands, bag: sec!.bag } : null;
        const { data: saved } = await admin.from('acq_games').update({
          pub, status: pub.phase === 'over' ? 'over' : 'active', waiting_pid: w == null ? null : pub.seats[w].pid,
          version: cur.version + 1, updated_at: new Date().toISOString(),
        }).eq('id', g.id).eq('version', cur.version).select('id');
        if (!saved || !saved.length) continue; // someone else saved first: try again on the new state
        await Promise.all([
          admin.from('acq_secret').update({ bag: game.bag, undo }).eq('game_id', g.id),
          admin.from('acq_hands').upsert(game.hands.map((tiles, s) => ({ game_id: g.id, seat: s, pid: pub.seats[s].pid, tiles, updated_at: new Date().toISOString() }))),
        ]);
        alerts(cur, before, pub, me.id);
        return json({ ok: true, seq: pub.seq });
      }
      return json({ error: 'The table was busy. Try again.' }, 409);
    }

    if (op === 'takeback') {
      // Undo a sent merger, as long as nobody has moved since.
      const { data: sec } = await admin.from('acq_secret').select('undo').eq('game_id', g.id).single();
      const u = sec?.undo;
      if (!u || u.pid !== me.id || u.version !== g.version) return json({ error: 'Too late to take that back: someone has already moved.' }, 409);
      const pub = structuredClone(u.pub);
      delete pub.undoBy;
      const w = waitingOn(pub);
      const { data: saved } = await admin.from('acq_games').update({
        pub, status: 'active', waiting_pid: w == null ? null : pub.seats[w].pid, version: g.version + 1, updated_at: new Date().toISOString(),
      }).eq('id', g.id).eq('version', g.version).select('id');
      if (!saved || !saved.length) return json({ error: 'Too late to take that back: someone has already moved.' }, 409);
      await Promise.all([
        admin.from('acq_secret').update({ bag: u.bag, undo: null }).eq('game_id', g.id),
        admin.from('acq_hands').upsert(u.hands.map((tiles: number[], s: number) => ({ game_id: g.id, seat: s, pid: pub.seats[s].pid, tiles, updated_at: new Date().toISOString() }))),
      ]);
      return json({ ok: true, seq: pub.seq });
    }

    return json({ error: 'Unknown request.' }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: e?.message || 'Server error' }, 500);
  }
});
