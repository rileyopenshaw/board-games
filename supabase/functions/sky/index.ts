// Sky Team game server. The page sends the id of the player picked on the home page (no logins).
// engine.js here must be an exact copy of site/sky-engine.js.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { newGame, restart, act, waitingOn, RuleError, SCENARIOS, ROLE } from './engine.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
function rng() { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; }
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const later = (p: Promise<unknown>) => { const rt = (globalThis as any).EdgeRuntime; const job = p.catch((e) => console.error(e)); if (rt && rt.waitUntil) rt.waitUntil(job); };

// ---------------------------------------------------------------- turn alerts (same keys as the other servers)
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
const waitPids = (pub: any) => [...new Set(waitingOn(pub).map((s: number) => pub.seats[s].pid))];
function alerts(g: any, before: any, pub: any, actor: string) {
  if (g.test) return;
  const url = `./#sky/${g.id}`, tag = 'sky-' + g.id, sc = SCENARIOS[pub.scenario];
  const was = new Set(before ? waitPids(before) : []);
  const jobs: Promise<void>[] = [];
  if (pub.phase === 'over' && before?.phase !== 'over') {
    for (const s of pub.seats) if (s.pid !== actor) jobs.push(pushTo(s.pid, { title: pub.result.win ? `Sky Team: landed at ${sc.code}` : `Sky Team: flight lost`, body: pub.result.reason, url, tag }));
  } else for (const pid of waitPids(pub)) if (pid !== actor && !was.has(pid)) {
    const title = pub.phase === 'brief' ? 'Sky Team: briefing' : pub.phase === 'reroll' ? 'Sky Team: reroll' : 'Sky Team: your die';
    jobs.push(pushTo(pid, { title, body: `${sc.code} ${sc.name}, ${pub.alt[pub.round].alt} feet`, url, tag }));
  }
  if (jobs.length) later(Promise.all(jobs));
}
async function saveDice(gameId: string, pub: any, dice: number[][]) {
  await admin.from('sky_dice').upsert(dice.map((d, seat) => ({ game_id: gameId, seat, pid: pub.seats[seat].pid, dice: d, updated_at: new Date().toISOString() })));
}
async function begin(g: any, seats: any[], scenario: string) {
  const game = newGame(seats, scenario, rng);
  await saveDice(g.id, game.pub, game.dice);
  const { data, error } = await admin.from('sky_games').update({ status: 'active', seats, scenario, pub: game.pub, waiting_pids: waitPids(game.pub), version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id).eq('version', g.version).select().single();
  if (error || !data) throw new Error('Could not start the flight. Try again.');
  return data;
}
async function record(cur: any, pub: any) {
  if (cur.test) return;
  const pair = pub.seats.map((s: any) => s.pid).sort().join(':');
  const { data } = await admin.from('sky_landings').select('*').eq('pair', pair).eq('scenario', pub.scenario).maybeSingle();
  await admin.from('sky_landings').upsert({ pair, scenario: pub.scenario, wins: (data?.wins || 0) + (pub.result.win ? 1 : 0), tries: (data?.tries || 0) + 1 });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const op = body.op;
    const pid = String(body.player || '');
    const { data: me } = /^[0-9a-f-]{36}$/i.test(pid) ? await admin.from('players').select('id, name').eq('id', pid).maybeSingle() : { data: null };
    if (!me) return json({ error: 'Pick your name on the home page first.' }, 401);
    const scenario = String(body.scenario || 'YUL');

    if (op === 'create') {
      if (!SCENARIOS[scenario]) return json({ error: 'Pick an airport.' }, 400);
      if (body.test) {
        const seats = [{ pid: me.id, name: me.name }, { pid: me.id, name: `${me.name} 2` }];
        const { data: g, error } = await admin.from('sky_games').insert({ host: me.id, test: true, scenario, invites: [{ pid: me.id, name: me.name, status: 'host', seat: 0 }], pids: [me.id] }).select().single();
        if (error) throw error;
        return json({ game: await begin(g, seats, scenario) });
      }
      const fid = String(body.invite || '');
      if (fid === me.id) return json({ error: 'Pick a friend to fly with.' }, 400);
      const { data: f } = await admin.from('players').select('id, name').eq('id', fid).maybeSingle();
      if (!f) return json({ error: 'Pick a friend to fly with.' }, 400);
      const seat = Number(body.seat) === 1 ? 1 : 0;
      const invites = [{ pid: me.id, name: me.name, status: 'host', seat }, { pid: f.id, name: f.name, status: 'invited', seat: 1 - seat }];
      const { data: g, error } = await admin.from('sky_games').insert({ host: me.id, scenario, invites, pids: [me.id, f.id] }).select().single();
      if (error) throw error;
      later(pushTo(f.id, { title: 'Sky Team: you are invited', body: `${me.name} wants you as ${ROLE[1 - seat]} into ${SCENARIOS[scenario].code}.`, url: './#skyteam', tag: 'skyinv-' + g.id }));
      return json({ game: g });
    }

    const { data: g } = await admin.from('sky_games').select('*').eq('id', String(body.gameId || '')).maybeSingle();
    if (!g) return json({ error: 'That flight is gone.' }, 404);

    if (op === 'answer') {
      const inv = g.invites.find((i: any) => i.pid === me.id && i.status === 'invited');
      if (g.status !== 'waiting' || !inv) return json({ error: 'That invite is no longer open.' }, 400);
      if (!body.accept) {
        await admin.from('sky_games').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', g.id);
        later(pushTo(g.host, { title: 'Sky Team: invite declined', body: `${me.name} passed for now.`, url: './#skyteam', tag: 'skyinv-' + g.id }));
        return json({ ok: true });
      }
      const seats: any[] = [];
      for (const i of g.invites) seats[i.seat] = { pid: i.pid, name: i.name };
      const started = await begin(g, seats, g.scenario);
      alerts(started, null, started.pub, me.id);
      return json({ game: started });
    }

    if (op === 'delete') {
      if (!g.pids.includes(me.id)) return json({ error: 'That is not your flight.' }, 403);
      if (g.status === 'active' && !g.test && g.host !== me.id) return json({ error: 'Only the host can remove this flight.' }, 403);
      await admin.from('sky_games').delete().eq('id', g.id);
      return json({ ok: true });
    }

    if (op === 'act') {
      if (g.status !== 'active') return json({ error: 'This flight is not in the air.' }, 400);
      const cmd = body.cmd || {};
      for (let attempt = 0; attempt < 5; attempt++) {
        const [{ data: cur }, { data: drows }] = await Promise.all([
          admin.from('sky_games').select('*').eq('id', g.id).single(),
          admin.from('sky_dice').select('seat, dice').eq('game_id', g.id),
        ]);
        const dice: number[][] = [[], []];
        for (const d of drows || []) dice[d.seat] = d.dice || [];
        const before = cur.pub, pub = structuredClone(cur.pub);
        const game: any = { pub, dice: dice.map((d) => [...d]) };
        const mine = pub.seats.map((s: any, i: number) => (s.pid === me.id ? i : -1)).filter((i: number) => i >= 0);
        const seat = Number(body.seat);
        if (!mine.includes(seat)) return json({ error: 'That is not your seat.' }, 403);
        let over = false;
        try {
          if (cmd.t === 'again') {
            if (pub.phase !== 'over') return json({ error: 'Finish this flight first.' }, 400);
            if (cmd.scenario && SCENARIOS[cmd.scenario] && cmd.scenario !== pub.scenario) { const gg = newGame(pub.seats, cmd.scenario, rng); gg.pub.seq = pub.seq; game.pub = gg.pub; game.dice = gg.dice; }
            else restart(game, rng);
          } else {
            act(game, seat, cmd, rng);
            over = game.pub.phase === 'over' && before.phase !== 'over';
          }
        } catch (e) {
          if (e instanceof RuleError) return json({ error: e.message }, 400);
          throw e;
        }
        const np = game.pub;
        const { data: saved } = await admin.from('sky_games').update({ pub: np, scenario: np.scenario, waiting_pids: waitPids(np), version: cur.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id).eq('version', cur.version).select('id');
        if (!saved || !saved.length) continue;
        await saveDice(g.id, np, game.dice);
        if (over) await record(cur, np);
        alerts(cur, before, np, me.id);
        return json({ ok: true, version: cur.version + 1, pub: np, dice: Object.fromEntries(mine.map((s: number) => [s, game.dice[s]])) });
      }
      return json({ error: 'The cockpit was busy. Try again.' }, 409);
    }
    return json({ error: 'Unknown request.' }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: e?.message || 'Server error' }, 500);
  }
});
