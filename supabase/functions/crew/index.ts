// The Crew game server. The page sends the id of the player picked on the home page (no logins).
// engine.js here must be an exact copy of site/crew-engine.js.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { newGame, startAttempt, act, waitingOn, RuleError, MISSIONS, LAST_MISSION, canComm, commPos, legal } from './engine.js';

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
// Who has to act now. In play that is only whoever's turn it is: a comm check never holds up the lead,
// so it alerts nobody. In the setup steps it is everyone the table is waiting on.
const mustAct = (pub: any): number[] => (pub.phase === 'play' ? (pub.turn == null || pub.proposal ? [] : [pub.turn]) : waitingOn(pub));
const waitPids = (pub: any) => [...new Set(mustAct(pub).map((s: number) => pub.seats[s].pid))];
function alerts(g: any, before: any, pub: any, actor: string) {
  const url = `./#crew/${g.id}`, tag = 'crew-' + g.id;
  const was = new Set(before ? waitPids(before) : []);
  const jobs: Promise<void>[] = [];
  if (pub.phase === 'over' && before?.phase !== 'over') {
    for (const pid of new Set(pub.seats.map((s: any) => s.pid))) if (pid !== actor) jobs.push(pushTo(pid as string, { title: pub.result.win ? `The Crew: mission ${pub.mission} complete` : `The Crew: mission ${pub.mission} failed`, body: pub.result.reason, url, tag }));
  } else for (const pid of waitPids(pub)) if (pid !== actor && !was.has(pid)) jobs.push(pushTo(pid, { title: 'The Crew: your move', body: `Mission ${pub.mission}`, url, tag }));
  // A comm check that just opened pings everyone who still has to answer it.
  const opened = pub.check && pub.log.find((e: any) => e.t === 'check' && e.n > (before?.seq ?? 0));
  if (opened) {
    const by = pub.seats[opened.seat]?.name || 'Someone';
    const pids = new Set(pub.seats.map((s: any, i: number) => (pub.check.ok.includes(i) ? null : s.pid)).filter((p: any) => p && p !== actor));
    for (const pid of pids) jobs.push(pushTo(pid as string, { title: 'The Crew: comm check', body: `${by} called a comm check. Communicate or say you are good to go.`, url, tag: 'crewchk-' + g.id }));
  }
  if (jobs.length) later(Promise.all(jobs));
}

// ---------------------------------------------------------------- premoves
// Moves a player queued ahead ({ play, take, comm } per seat), played here as soon as they can go,
// whether or not that player has the app open. Communications go first (the moment communicating
// opens), then the task or card of whoever's turn it is. One that can no longer happen is dropped.
// Returns true if anything was played.
function runPremoves(game: any, pres: any[]): boolean {
  const { pub } = game, n = pub.seats.length;
  let any = false;
  for (let guard = 0; guard < 60 && pub.phase !== 'over'; guard++) {
    for (let s = 0; s < n; s++) {
      const p = pres[s], hand = game.hands[s] || [];
      if (!p) continue;
      if (p.play && !hand.includes(p.play)) delete p.play;
      if (p.comm && (pub.crew[s].commUsed || !hand.includes(p.comm) || pub.roles.mute === s)) delete p.comm;
      if (p.take && (pub.phase !== 'draft' || !pub.pool.some((t: any) => t.card === p.take))) delete p.take;
    }
    let moved = false;
    for (let s = 0; s < n && !moved; s++) {
      const p = pres[s];
      if (p?.comm && canComm(pub, s)) {
        const c = p.comm; delete p.comm;
        if (commPos(game.hands[s], c)) { act(game, s, { t: 'comm', card: c }); moved = true; }
      }
    }
    if (!moved && pub.turn != null) {
      const s = pub.turn, p = pres[s];
      if (p?.take && pub.phase === 'draft') {
        const i = pub.pool.findIndex((t: any) => t.card === p.take); delete p.take;
        if (i >= 0) { act(game, s, { t: 'take', i }); moved = true; }
      } else if (p?.play && pub.phase === 'play' && !pub.proposal) {
        const c = p.play; delete p.play;
        if (legal(pub, game.hands[s]).includes(c)) { act(game, s, { t: 'play', card: c }); moved = true; }
      }
    }
    if (!moved) break;
    any = true;
  }
  return any;
}
const preOf = (p: any) => (p && Object.keys(p).length ? p : null);

// ---------------------------------------------------------------- saving
async function begin(g: any, seats: { pid: string; name: string }[], mission: number) {
  const game = newGame(seats, mission, rng);
  await admin.from('crew_hands').upsert(game.hands.map((cards: string[], seat: number) => ({ game_id: g.id, seat, pid: seats[seat].pid, cards })));
  const { data, error } = await admin.from('crew_games').update({
    status: 'active', seats, pub: game.pub, mission, waiting_pids: waitPids(game.pub), version: g.version + 1, updated_at: new Date().toISOString(),
  }).eq('id', g.id).eq('version', g.version).select().single();
  if (error || !data) throw new Error('Could not start the game. Try again.');
  return data;
}

// A campaign crew's logbook: attempts per mission, and how far the crew has got.
async function record(crewId: string, pub: any) {
  const { data: crew } = await admin.from('crew_crews').select('progress').eq('id', crewId).single();
  if (!crew) return;
  const p = crew.progress || { reached: 1, log: {} };
  const k = String(pub.mission);
  const e = p.log[k] || { attempts: 0, distress: false, done: false };
  if (!e.done) {
    e.attempts++;
    if (pub.distress) e.distress = true;
    if (pub.result.win) { e.done = true; p.reached = Math.max(p.reached, Math.min(LAST_MISSION, pub.mission + 1)); if (pub.mission === LAST_MISSION) p.finished = true; }
  }
  p.log[k] = e;
  await admin.from('crew_crews').update({ progress: p, updated_at: new Date().toISOString() }).eq('id', crewId);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const op = body.op;
    const pid = String(body.player || '');
    const { data: me } = /^[0-9a-f-]{36}$/i.test(pid) ? await admin.from('players').select('id, name').eq('id', pid).maybeSingle() : { data: null };
    if (!me) return json({ error: 'Pick your name on the home page first.' }, 401);
    const missionOk = (m: number) => Number.isInteger(m) && !!MISSIONS[m];

    if (op === 'create') {
      if (body.test) {
        // Test table: you sit in every seat, and it starts right away.
        const n = Math.max(3, Math.min(4, Number(body.test) || 3));
        const mission = Number(body.mission) || 1;
        if (!missionOk(mission)) return json({ error: 'Pick a mission from 1 to 50.' }, 400);
        const seats = [...Array(n)].map((_, i) => ({ pid: me.id, name: i ? `${me.name} ${i + 1}` : me.name }));
        const { data: g, error } = await admin.from('crew_games').insert({ host: me.id, test: true, mission, invites: [{ pid: me.id, name: me.name, status: 'host' }], pids: [me.id] }).select().single();
        if (error) throw error;
        return json({ game: await begin(g, seats, mission) });
      }
      let crewId: string | null = null, mission = Number(body.mission) || 1, invites: any[];
      if (body.crew) {
        // A new session for a campaign crew: everyone in the crew is invited, at the mission they reached.
        const { data: crew } = await admin.from('crew_crews').select('*').eq('id', String(body.crew)).maybeSingle();
        if (!crew || !crew.pids.includes(me.id)) return json({ error: 'That crew was not found.' }, 404);
        const { data: open } = await admin.from('crew_games').select('id').eq('crew_id', crew.id).in('status', ['waiting', 'active']);
        if (open && open.length) return json({ error: 'This crew already has a game going.' }, 400);
        crewId = crew.id;
        mission = Math.min(LAST_MISSION, Number(body.mission) || crew.progress.reached || 1);
        if (mission > (crew.progress.reached || 1)) return json({ error: 'Your crew has not reached that mission yet.' }, 400);
        invites = crew.members.map((m: any) => ({ pid: m.pid, name: m.name, status: m.pid === me.id ? 'host' : 'invited' }));
      } else {
        const ids = [...new Set((body.invite || []).map(String))].filter((x) => x !== me.id);
        if (ids.length < 2 || ids.length > 3) return json({ error: 'Pick 2 or 3 friends: The Crew is played here with 3 or 4.' }, 400);
        if (!body.campaign && !missionOk(mission)) return json({ error: 'Pick a mission from 1 to 50.' }, 400);
        const { data: friends } = await admin.from('players').select('id, name').in('id', ids);
        if (!friends || friends.length !== ids.length) return json({ error: 'A player you picked was not found.' }, 400);
        const order = ids.map((id) => friends.find((f: any) => f.id === id));
        invites = [{ pid: me.id, name: me.name, status: 'host' }, ...order.map((f: any) => ({ pid: f.id, name: f.name, status: 'invited' }))];
        if (body.campaign) {
          // A new crew is formed now; it keeps its logbook across sessions.
          const name = String(body.name || '').trim().slice(0, 40) || `${me.name}'s crew`;
          const { data: crew, error } = await admin.from('crew_crews').insert({ name, members: invites.map((i) => ({ pid: i.pid, name: i.name })), pids: invites.map((i) => i.pid) }).select().single();
          if (error) throw error;
          crewId = crew.id; mission = 1;
        }
      }
      const { data: g, error } = await admin.from('crew_games').insert({ host: me.id, crew_id: crewId, mission, invites, pids: invites.map((i) => i.pid) }).select().single();
      if (error) throw error;
      const others = invites.filter((i) => i.status === 'invited');
      later(Promise.all(others.map((f: any) => pushTo(f.pid, { title: 'The Crew: you are invited', body: `${me.name} wants you on a mission.`, url: './#crew', tag: 'crewinv-' + g.id }))));
      return json({ game: g });
    }

    const { data: g } = await admin.from('crew_games').select('*').eq('id', String(body.gameId || '')).maybeSingle();
    if (!g) return json({ error: 'That game is gone.' }, 404);

    if (op === 'answer') {
      if (g.status !== 'waiting') return json({ error: 'That invite is no longer open.' }, 400);
      const inv = g.invites.find((i: any) => i.pid === me.id && i.status === 'invited');
      if (!inv) return json({ error: 'That invite is no longer open.' }, 400);
      inv.status = body.accept ? 'accepted' : 'declined';
      const { data: upd, error } = await admin.from('crew_games').update({ invites: g.invites, version: g.version + 1, updated_at: new Date().toISOString() }).eq('id', g.id).eq('version', g.version).select().single();
      if (error || !upd) return json({ error: 'Something changed. Try again.' }, 409);
      later(pushTo(g.host, { title: body.accept ? 'The Crew: invite accepted' : 'The Crew: invite declined', body: `${me.name} ${body.accept ? 'is in' : 'passed for now'}.`, url: './#crew', tag: 'crewinv-' + g.id }));
      if (!upd.invites.some((i: any) => i.status === 'invited')) {
        const yes = upd.invites.filter((i: any) => i.status === 'host' || i.status === 'accepted');
        // A crew session needs the whole crew; a quick game starts with 3 or more.
        const full = g.crew_id ? yes.length === upd.invites.length : yes.length >= 3;
        if (full) {
          const started = await begin(upd, yes.map((i: any) => ({ pid: i.pid, name: i.name })), upd.mission);
          alerts(started, null, started.pub, me.id);
          return json({ game: started });
        }
        await admin.from('crew_games').update({ status: 'cancelled' }).eq('id', g.id);
      }
      return json({ game: upd });
    }

    if (op === 'start') {
      if (g.host !== me.id || g.status !== 'waiting') return json({ error: 'Only the host can start this game.' }, 403);
      const yes = g.invites.filter((i: any) => i.status === 'host' || i.status === 'accepted');
      if (g.crew_id && yes.length !== g.invites.length) return json({ error: 'A crew mission needs the whole crew.' }, 400);
      if (yes.length < 3) return json({ error: 'The Crew needs at least 3 crew members.' }, 400);
      const started = await begin(g, yes.map((i: any) => ({ pid: i.pid, name: i.name })), g.mission);
      alerts(started, null, started.pub, me.id);
      return json({ game: started });
    }

    if (op === 'delete') {
      if (g.host !== me.id && !(g.status === 'waiting' && g.pids.includes(me.id))) return json({ error: 'Only the host can remove this game.' }, 403);
      await admin.from('crew_games').delete().eq('id', g.id);
      return json({ ok: true });
    }

    if (op === 'premove') {
      // body: { gameId, seat, kind: 'play' | 'take' | 'comm', card } (card null clears it)
      if (g.status !== 'active') return json({ error: 'This game is not being played.' }, 400);
      const seat = Number(body.seat), kind = String(body.kind), card = body.card == null ? null : String(body.card);
      if (!['play', 'take', 'comm'].includes(kind)) return json({ error: 'Unknown premove.' }, 400);
      for (let attempt = 0; attempt < 5; attempt++) {
        const [{ data: cur }, { data: hrows }] = await Promise.all([
          admin.from('crew_games').select('*').eq('id', g.id).single(),
          admin.from('crew_hands').select('seat, cards, pre').eq('game_id', g.id),
        ]);
        const pub = structuredClone(cur.pub);
        if (pub.seats[seat]?.pid !== me.id) return json({ error: 'That is not your seat.' }, 403);
        const hands: string[][] = [], pres: any[] = [];
        for (const h of hrows || []) { hands[h.seat] = h.cards; pres[h.seat] = h.pre ? { ...h.pre } : null; }
        pres[seat] = { ...(pres[seat] || {}) };
        if (card) pres[seat][kind] = card; else delete pres[seat][kind];
        // If it can go right now (the turn came while it was being set up), play it.
        const game: any = { pub, hands: hands.map((h) => [...(h || [])]) };
        const before = cur.pub;
        let moved = false;
        try { moved = runPremoves(game, pres); } catch (e) { if (!(e instanceof RuleError)) throw e; }
        if (!moved) {
          await admin.from('crew_hands').update({ pre: preOf(pres[seat]) }).eq('game_id', g.id).eq('seat', seat);
          return json({ ok: true });
        }
        const { data: saved } = await admin.from('crew_games').update({
          pub, mission: pub.mission, waiting_pids: waitPids(pub), version: cur.version + 1, updated_at: new Date().toISOString(),
        }).eq('id', g.id).eq('version', cur.version).select('id');
        if (!saved || !saved.length) continue;
        await admin.from('crew_hands').upsert(game.hands.map((cards: string[], s: number) => ({ game_id: g.id, seat: s, pid: pub.seats[s].pid, cards, pre: preOf(pres[s]), updated_at: new Date().toISOString() })));
        if (pub.phase === 'over' && before.phase !== 'over' && cur.crew_id && !cur.test) await record(cur.crew_id, pub);
        alerts(cur, before, pub, me.id);
        return json({ ok: true, moved: true });
      }
      return json({ error: 'The table was busy. Try again.' }, 409);
    }

    if (op === 'act') {
      if (g.status !== 'active') return json({ error: 'This game is not being played.' }, 400);
      const cmd = body.cmd || {};
      for (let attempt = 0; attempt < 5; attempt++) {
        // The table and the hands are read together to save a round trip.
        const [{ data: cur }, { data: hrows }] = await Promise.all([
          admin.from('crew_games').select('*').eq('id', g.id).single(),
          admin.from('crew_hands').select('seat, cards, pre').eq('game_id', g.id),
        ]);
        const hands: string[][] = [], pres: any[] = [];
        for (const h of hrows || []) { hands[h.seat] = h.cards; pres[h.seat] = h.pre ? { ...h.pre } : null; }
        const before = cur.pub, pub = structuredClone(cur.pub);
        const game: any = { pub, hands: hands.map((h) => [...(h || [])]) };
        // Which seat is acting: on a test table you sit everywhere, so the page says which.
        const mine = pub.seats.map((s: any, i: number) => (s.pid === me.id ? i : -1)).filter((i: number) => i >= 0);
        const seat = Number(body.seat);
        if (!mine.includes(seat)) return json({ error: 'That is not your seat.' }, 403);
        let recorded = false;
        try {
          if (cmd.t === 'again') {
            // After an attempt: try again, go on to the next mission, or pick another.
            if (pub.phase !== 'over') return json({ error: 'Finish this attempt first.' }, 400);
            let mission = Number(cmd.mission) || pub.mission;
            if (!missionOk(mission)) return json({ error: 'Pick a mission from 1 to 50.' }, 400);
            if (cur.crew_id) {
              const { data: crew } = await admin.from('crew_crews').select('progress').eq('id', cur.crew_id).single();
              if (mission > (crew?.progress?.reached || 1)) return json({ error: 'Your crew has not reached that mission yet.' }, 400);
            }
            startAttempt(game, mission, mission === pub.mission ? pub.attempt + 1 : 1, rng);
            pres.fill(null); // a new deal: nothing queued carries over
          } else {
            act(game, seat, cmd, rng);
            // Then whatever the others queued that can go now.
            runPremoves(game, pres);
            recorded = pub.phase === 'over' && before.phase !== 'over';
          }
        } catch (e) {
          if (e instanceof RuleError) return json({ error: e.message }, 400);
          throw e;
        }
        const { data: saved } = await admin.from('crew_games').update({
          pub, mission: pub.mission, waiting_pids: waitPids(pub), version: cur.version + 1, updated_at: new Date().toISOString(),
        }).eq('id', g.id).eq('version', cur.version).select('id');
        if (!saved || !saved.length) continue; // someone else saved first: try again on the new state
        await admin.from('crew_hands').upsert(game.hands.map((cards: string[], s: number) => ({ game_id: g.id, seat: s, pid: pub.seats[s].pid, cards, pre: preOf(pres[s]), updated_at: new Date().toISOString() })));
        if (recorded && cur.crew_id && !cur.test) await record(cur.crew_id, pub);
        alerts(cur, before, pub, me.id);
        // Send the new table straight back so the player who moved does not have to fetch it again.
        return json({ ok: true, seq: pub.seq, version: cur.version + 1, pub, hands: Object.fromEntries(mine.map((s: number) => [s, game.hands[s]])) });
      }
      return json({ error: 'The table was busy. Try again.' }, 409);
    }

    return json({ error: 'Unknown request.' }, 400);
  } catch (e: any) {
    console.error(e);
    return json({ error: e?.message || 'Server error' }, 500);
  }
});
