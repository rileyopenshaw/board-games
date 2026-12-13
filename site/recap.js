// Board state at any point in the log, rebuilt from the current view by undoing
// each later entry's recorded changes (fx). Entries from before fx existed are skipped.

export function cloneBoard(view) {
  const units = {};
  for (const [k, u] of Object.entries(view.units)) units[k] = { ...u };
  const control = {};
  for (const [t, c] of Object.entries(view.control)) control[t] = { ...c };
  return { units, control, targets: { ...view.targets } };
}

function setControl(b, tile, val) {
  b.control[tile] = { ...(b.control[tile] || {}) };
  for (const sd of ['US', 'DE']) {
    if (val[sd]) b.control[tile][sd] = val[sd];
    else delete b.control[tile][sd];
  }
}

// dir 0 = state before the entry, dir 1 = state after it.
export function applyFx(b, entry, dir) {
  for (const f of entry.fx || []) {
    if (f.u && b.units[f.u]) {
      b.units[f.u].tile = f.t[dir];
      b.units[f.u].suppressed = f.s[dir];
    } else if (f.c) setControl(b, f.c, dir ? f.a : f.b);
    else if (f.tg) b.targets[f.tg] = dir ? f.a : f.b;
  }
  return b;
}

// Board as it stood just before entry number minN (undoing every entry with n >= minN).
export function boardBefore(view, minN) {
  const b = cloneBoard(view);
  const later = view.log.filter((l) => l.n >= minN && l.fx).sort((x, y) => y.n - x.n);
  for (const l of later) applyFx(b, l, 0);
  return b;
}

export const hasBoardFx = (l) => !!(l.fx && l.fx.length);
