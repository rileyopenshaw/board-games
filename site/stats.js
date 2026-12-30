// End of battle statistics, worked out from the battle's whole log.
import { UNIT_NAME, SIDE_NAME } from './engine.js';

const SIDES = ['US', 'DE'];
// Chance one die hits: a 0 (shown as 10) always hits, otherwise the roll must reach the number needed.
const dieChance = (need) => Math.min(1, (1 + Math.max(0, 10 - Math.max(1, need))) / 10);
const shotChance = (l) => 1 - Math.pow(1 - dieChance(l.need), l.dice.length);
const unitOf = (key) => {
  const [side, type, squad] = String(key || '').split('-');
  return UNIT_NAME[type] ? { side, type, squad: squad || null } : null;
};
export const unitName = (key, withSide = false) => {
  const u = unitOf(key);
  if (!u) return 'a unit';
  return `${withSide ? SIDE_NAME[u.side] + ' ' : ''}${UNIT_NAME[u.type]}${u.squad ? ' ' + u.squad : ''}`;
};

function blank() {
  return {
    shots: 0, hits: 0, exp: 0, odds: [], dice: 0, rollSum: 0, tens: 0, ones: 0, hitStreak: 0, missStreak: 0,
    attacks: 0, blasts: 0, suppress: 0, cards: 0, wiped: 0, suppressed: 0, emptyShells: 0,
    moves: 0, tiles: 0, scouts: 0, fogAdded: 0, controls: 0, recon: 0, conceal: 0, radio: 0, targets: 0,
    bolstered: 0, drawn: 0, inspired: 0, hunkers: 0, rallies: 0, initiative: 0, actions: 0,
    byUnit: {}, hitBy: {}, shotAt: {}, longShot: null, sureMiss: null, bigRound: {},
  };
}
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

export function battleStats(log) {
  const S = { US: blank(), DE: blank() };
  const streak = { US: { h: 0, m: 0 }, DE: { h: 0, m: 0 } };
  let rounds = 0;
  const per = {}; // round -> { init, US: extra hits that round, DE: ... }
  const at = (r) => (per[r] ||= { init: null, US: 0, DE: 0 });
  for (const l of log) {
    rounds = Math.max(rounds, l.round || 0);
    const t = l.text || '';
    if (l.reveal || /^Initiative bids:/.test(t)) {
      const m = /\. (US|Germany) (takes|keeps) the initiative\.$/.exec(t);
      if (m) { const sd = m[1] === 'US' ? 'US' : 'DE'; S[sd].initiative++; at(l.round).init = sd; }
      continue;
    }
    const s = S[l.side];
    if (!s) continue;
    if (/initiative card\.$|took back|ended their turn|shuffled their discard|withdrew/.test(t)) continue;
    s.actions++;
    if (l.att) bump(s.byUnit, l.att);
    if (l.dice && l.need != null) {
      const p = shotChance(l);
      s.shots++; s.exp += p; s.odds.push(p);
      at(l.round)[l.side] += (l.hit ? 1 : 0) - p;
      s.dice += l.dice.length;
      for (const r of l.dice) { s.rollSum += r === 0 ? 10 : r; if (r === 0) s.tens++; if (r === 1) s.ones++; }
      if (l.kind === 'blast') s.blasts++; else if (l.kind === 'suppress') s.suppress++; else s.attacks++;
      const st = streak[l.side];
      if (l.hit) {
        s.hits++; st.h++; st.m = 0; s.hitStreak = Math.max(s.hitStreak, st.h);
        if (l.att) bump(s.hitBy, l.att);
        if (!s.longShot || p < s.longShot.p) s.longShot = { p, att: l.att, tgt: l.tgt, round: l.round };
      } else {
        st.m++; st.h = 0; s.missStreak = Math.max(s.missStreak, st.m);
        if (!s.sureMiss || p > s.sureMiss.p) s.sureMiss = { p, att: l.att, tgt: l.tgt, round: l.round };
      }
      if (l.tgt) bump(S[l.side === 'US' ? 'DE' : 'US'].shotAt, l.tgt);
      if (/lost a card/.test(t)) { s.cards++; bump(s.bigRound, l.round); }
      if (/no cards left to lose and was removed from the board/.test(t)) { s.cards++; s.wiped++; bump(s.bigRound, l.round); }
      if (l.hit && l.kind === 'suppress') s.suppressed++;
      continue;
    }
    if (/shelled .*, but no units were there\.$/.test(t)) { s.emptyShells++; continue; }
    const path = l.ctx && Array.isArray(l.ctx.path) ? l.ctx.path.length : 0;
    let m;
    if (/ (moved|stalked) to /.test(t) || / guided /.test(t)) { s.moves++; s.tiles += path || 1; }
    else if ((m = / scouted to [^,.]+(?:, adding (\d+) Fog of War)?\./.exec(t))) { s.scouts++; s.tiles += path || 1; s.fogAdded += +(m[1] || 0); }
    else if (/ took control of /.test(t)) s.controls++;
    else if (/ used Recon:/.test(t)) s.recon++;
    else if (/ used Conceal:/.test(t)) s.conceal++;
    else if (/ radioed intelligence /.test(t)) s.radio++;
    else if (/ targeted /.test(t)) s.targets++;
    else if ((m = / bolstered: (.+)\.$/.exec(t))) s.bolstered += m[1] === 'nothing' ? 0 : m[1].split(', ').length;
    else if ((m = / drew (\d+) card/.exec(t))) s.drawn += +m[1];
    else if ((m = / inspired: (.+) returned to hand\.$/.exec(t))) s.inspired += m[1] === 'nothing' ? 0 : m[1].split(', ').length;
    else if (/ hunkered down /.test(t)) s.hunkers++;
    else if (/ recovered from suppression /.test(t)) s.rallies++;
  }
  const top = (o) => { const e = Object.entries(o).sort((a, b) => b[1] - a[1])[0]; return e ? { key: e[0], n: e[1] } : null; };
  for (const sd of SIDES) {
    const s = S[sd];
    s.rate = s.shots ? s.hits / s.shots : 0;
    s.avgOdds = s.odds.length ? s.odds.reduce((a, b) => a + b, 0) / s.odds.length : 0;
    s.luck = s.odds.length ? s.hits / s.odds.length - s.avgOdds : 0;
    s.extraHits = s.hits - s.exp;
    s.avgRoll = s.dice ? s.rollSum / s.dice : 0;
    s.deadliest = top(s.hitBy);
    s.busiest = top(s.byUnit);
    s.mostShot = top(s.shotAt);
    s.bloodiest = top(s.bigRound);
  }
  // Luck over the battle: each side's running total of hits above or below the odds, round by round,
  // with who held the initiative that round.
  const timeline = [];
  const run = { US: 0, DE: 0 };
  for (let r = 1; r <= rounds; r++) {
    const x = per[r] || { init: null, US: 0, DE: 0 };
    run.US += x.US; run.DE += x.DE;
    timeline.push({ r, init: x.init, US: run.US, DE: run.DE });
  }
  return { rounds, S, timeline };
}

// When each side's Platoon Sergeant turned up, measured in hands. Each round a side draws a hand of 4. After a
// shuffle (or at the start of the battle) a Sergeant sitting in an N-card deck could arrive in any of the
// hands it takes to get through that deck; on average it arrives around the middle one. Each time a Sergeant
// is drawn we note which hand it came in and the hand it would arrive in on average, so "hands early" is the
// average hand minus the actual one. If the deck ran out partway through a hand, the cards already drawn that
// hand count toward the first hand of the new deck.
// Uses the record's draw moves: each names the card (c), its type (ty) and its place in the deck (i, counted
// from the bottom, so i + 1 cards were left when it was drawn). Draws hidden from you (the other side's, mid
// battle) carry none of that and are skipped.
export function sergeantLuck(log) {
  const out = { US: [], DE: [] };
  const handN = { US: 0, DE: 0 }; // cards drawn so far in the current hand
  const start = {}; // card id -> { N, c0 } where its current stretch in the deck began
  const pending = { US: [], DE: [] }; // Sergeants that went into the deck, waiting for the next draw to size it
  const first = { US: null, DE: null }; // the opening deck: size and hand count at the first draw
  const seen = new Set();
  const avgHand = (N, c0) => { let s = 0; for (let k = 1; k <= N; k++) s += Math.ceil((k + c0) / 4); return s / N; };
  for (const l of log) {
    if (/^Round \d+ begins/.test(l.text || '')) { handN.US = 0; handN.DE = 0; }
    for (const m of l.mv || []) {
      const sd = m.s;
      if (!out[sd]) continue;
      if (m.t === 'deck' && m.ty === 'PlatoonSergeant' && m.c) { pending[sd].push(m.c); seen.add(m.c); continue; }
      if (m.f !== 'deck' || m.t !== 'hand') continue;
      if (m.i == null) continue; // a draw you can't see
      const left = m.i + 1;
      if (!first[sd]) first[sd] = { N: left, c0: handN[sd] };
      // any Sergeant that went into the deck since the last draw starts its stretch now, at this deck size
      for (const c of pending[sd]) start[c] = { N: left, c0: handN[sd] };
      pending[sd] = [];
      if (m.ty === 'PlatoonSergeant' && m.c) {
        const st = start[m.c] || (!seen.has(m.c) ? first[sd] : null);
        seen.add(m.c);
        if (st) {
          const k = st.N - m.i, hand = Math.ceil((k + st.c0) / 4), avg = avgHand(st.N, st.c0);
          out[sd].push({ round: l.round, deck: st.N, hand, hands: Math.ceil((st.N + st.c0) / 4), avg, early: avg - hand });
        }
        delete start[m.c];
      }
      handN[sd]++;
    }
  }
  return out;
}
