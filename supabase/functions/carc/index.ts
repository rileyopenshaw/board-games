// Carcassonne game server. The page sends the id of the player picked on the home page (no logins).
// engine.js here must be an exact copy of site/carc-engine.js.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { COLORS, newGame, act, waitingOn, RuleError } from './engine.js';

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

// ---------------------------------------------------------------- turn alerts (same keys as the other games)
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

function alerts(g: any, before: any, pub: any, actor: string) {
  const url = `./#carc/${g.id}`, tag = 'carc-' + g.id;
  const jobs: Promise<void>[] = [];
  if (pub.phase === 'over' && before.phase !== 'over') {
    const names = pub.result.winners.map((s: number) => pub.seats[s].name).join(' and ');
    for (const pid of new Set(pub.seats.map((s: any) => s.pid))) if (pid !== actor) jobs.push(pushTo(pid as string, { title: 'Carcassonne: game over', body: `${names} won with ${Math.max(...pub.scores)} points.`, url, tag }));
  } else {
    const w = waitingOn(pub), wb = waitingOn(before);
    const pid = w == null ? null : pub.seats[w].pid;
    if (pid && pid !== actor && (w !== wb || before.phase !== pub.phase)) jobs.push(pushTo(pid, { title: 'Carcassonne: your turn', body: `${pub.left + 1} tiles left. Your score: ${pub.scores[w]}.`, url, tag }));
  }
  if (jobs.length) later(Promise.all(jobs));
}

async function begin(g: any, seats: { pid: string; name: string; color?: string }[]) {
  const game = newGame(seats, rng, { river: g.river });
  await admin.from('carc_secret').upsert({ game_id: g.id, bag: game.bag });
  const { data, error } = await admin.from('carc_games').update({
    status: 'active', seats: game.pub.seats, pub: game.pub, waiting_pid: seats[waitingOn(game.pub)].pid, version: g.version + 1, updated_at: new Date().toISOString(),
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

    const pickC = COLORS.includes(body.color) ? body.color : undefined;
    if (op === 'create') {
      const river = !!body.river;
      if (body.test) {
        const n = Math.max(2, Math.min(5, Number(body.test) || 2));
        const seats = [...Array(n)].map((_, i) => ({ pid: me.id, name: i ? `${me.name} ${i + 1}` : me.name, ...(i === 0 && pickC ? { color: pickC } : {}) }));
        const { data: g, error } = await admin.from('carc_games').insert({ host: me.id, test: true, river, invites: [{ pid: me.id, name: me.name, status: 'host' }], pids: [me.id] }).select().single();
        if (error) throw error;
        return json({ game: await begin(g, seats) });
      }
      const ids = [...new Set((body.invite || []).map(String))].filter((x) => x !== me.id);
      if (ids.length < 1 || ids.length > 4) return json({ error: 'Invite 1 to 4 friends.' }, 400);
      const { data: friends } = await admin.from('players').select('id, name').in('id', ids);
      if (!friends || friends.length !== ids.length) return json({ error: 'A player you picked was not found.' }, 400);
      const invites = [{ pid: me.id, name: me.name, status: 'host', ...(pickC ? { color: pickC } : {}) }, ...friends.map((f: any) => ({ pid: f.id, name: f.name, status: 'invited' }))];
      const { data: g, error } = await admin.from('carc_games').insert({ host: me.id, river, invites, pids: invites.map((i) => i.pid) }).select().single();
      if (error) throw error;
      const others = friends.length > 1 ? ` with ${friends.length - 1} other${friends.length > 2 ? 's' : ''}` : '';
      later(Promise.all(friends.map((f: any) => pushTo(f.id, { title: 'Carcassonne: you are invited', body: `${me.name} invited you to a game of Carcassonne${others}. Tap to answer.`, url: './#carcassonne', tag: 'carcinv-' + g.id }))));
      return json({ game: g });
    }

    const { data: g } = await admin.from('carc_games').select('*').eq('id', String(body.gameId || '')).maybeSingle();
    if (!g) return json({ error: 'That game is gone.' }, 404);

    if (op === 'answer') {
      if (g.status !== 'waiting') return json({ error: 'That invite is no longer open.' }, 400);
      const inv = g.invites.find((i: any) => i.pid === me.id && i.status === 'invited');
      if (!inv) return json({ error: 'That invite is no longer open.' }, 400);
      if (body.accept && pickC) {
        // colours go first come, first served
        if (g.invites.some((i: any) => i.pid !== me.id && (i.status === 'host' || i.status === 'accepted') && i.color === pickC)) return json({ error: 'Someone just took that color. Pick another.' }, 409);
        inv.color = pickC;
      }
      inv.status = body.accept ? 'accepted' : 'declined';
      const { data: upd, error } = await admin.from('carc_games').update({ invites: g.invites, version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id).eq('version', g.version).select().single();
      if (error || !upd) return json({ error: 'Something changed. Try again.' }, 409);
      later(pushTo(g.host, { title: body.accept ? 'Carcassonne: invite accepted' : 'Carcassonne: invite declined', body: `${me.name} ${body.accept ? 'is in' : 'passed for now'}.`, url: './#carcassonne', tag: 'carcinv-' + g.id }));
      if (!upd.invites.some((i: any) => i.status === 'invited')) {
        const yes = upd.invites.filter((i: any) => i.status === 'host' || i.status === 'accepted');
        if (yes.length >= 2) {
          const started = await begin(upd, yes.map((i: any) => ({ pid: i.pid, name: i.name, color: i.color })));
          alerts(started, { phase: 'none' }, started.pub, me.id);
          return json({ game: started });
        }
        await admin.from('carc_games').update({ status: 'cancelled' }).eq('id', g.id);
      }
      return json({ game: upd });
    }

    if (op === 'start') {
      if (g.host !== me.id || g.status !== 'waiting') return json({ error: 'Only the host can start this game.' }, 403);
      const yes = g.invites.filter((i: any) => i.status === 'host' || i.status === 'accepted');
      if (yes.length < 2) return json({ error: 'Wait for at least one friend to accept.' }, 400);
      const started = await begin(g, yes.map((i: any) => ({ pid: i.pid, name: i.name, color: i.color })));
      alerts(started, { phase: 'none' }, started.pub, me.id);
      return json({ game: started });
    }

    if (op === 'delete') {
      if (g.host !== me.id && !(g.status === 'waiting' && g.pids.includes(me.id))) return json({ error: 'Only the host can remove this game.' }, 403);
      if (g.status === 'active' && !g.test) return json({ error: 'Finish or withdraw from the game first.' }, 400);
      await admin.from('carc_games').delete().eq('id', g.id);
      return json({ ok: true });
    }

    if (op === 'resign') {
      if (g.status !== 'active') return json({ error: 'This game is not being played.' }, 400);
      const pub = g.pub;
      const seat = pub.seats.findIndex((s: any) => s.pid === me.id);
      if (seat < 0) return json({ error: 'You are not in this game.' }, 403);
      pub.phase = 'over';
      pub.seq += 1;
      pub.log.push({ n: pub.seq, t: 'withdraw', seat });
      const best = Math.max(...pub.scores.filter((_: number, i: number) => i !== seat));
      pub.result = { winners: pub.scores.map((s: number, i: number) => (i !== seat && s === best ? i : -1)).filter((i: number) => i >= 0), scores: [...pub.scores], withdrew: seat };
      await admin.from('carc_games').update({ pub, status: 'over', waiting_pid: null, version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id);
      return json({ ok: true });
    }

    if (op === 'act') {
      if (g.status !== 'active') return json({ error: 'This game is not being played.' }, 400);
      for (let attempt = 0; attempt < 4; attempt++) {
        const { data: cur } = await admin.from('carc_games').select('*').eq('id', g.id).single();
        const { data: sec } = await admin.from('carc_secret').select('bag').eq('game_id', g.id).single();
        const pub = structuredClone(cur.pub), before = cur.pub;
        const game = { pub, bag: [...sec!.bag] };
        const seat = waitingOn(pub);
        if (seat == null || pub.seats[seat].pid !== me.id) return json({ error: 'It is not your turn.' }, 403);
        if (body.seq != null && body.seq !== pub.seq) return json({ error: 'The table moved on. Have another look.' }, 409);
        try {
          act(game, seat, body.cmd || {});
        } catch (e) {
          if (e instanceof RuleError) return json({ error: e.message }, 400);
          throw e;
        }
        const w = waitingOn(pub);
        const { data: saved } = await admin.from('carc_games').update({
          pub, status: pub.phase === 'over' ? 'over' : 'active', waiting_pid: w == null ? null : pub.seats[w].pid,
          version: cur.version + 1, updated_at: new Date().toISOString(),
        }).eq('id', g.id).eq('version', cur.version).select('id');
        if (!saved || !saved.length) continue;
        await admin.from('carc_secret').update({ bag: game.bag }).eq('game_id', g.id);
        alerts(cur, before, pub, me.id);
        return json({ ok: true, seq: pub.seq });
      }
      return json({ error: 'The table was busy. Try again.' }, 409);
    }

    return json({ error: 'Unknown request.' }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: e?.message || 'Server error' }, 500);
  }
});
