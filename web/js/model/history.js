// What was seen to change while this page was open. It is made of looks at the
// graph, not of a log that the database keeps, so it also knows when nobody looked.
export const MOST = 5000; // changes to keep
export const BLIND = 10_000; // milliseconds without a look, after which changes may have been missed

export class History {
  batches = []; // newest first: {at, since, you, more, changes: [{what, key, label, name, before, after, edges}]}
  gaps = []; // {from, to, why}, oldest first
  start = null;
  last = null; // when the graph was last looked at

  /** Notes that the graph was read at this time. Returns when the time before it, that nobody saw, began. */
  look(at, why) {
    this.start ??= at;
    const from = this.last;
    this.last = at;
    if (from === null || at - from <= BLIND) return undefined;
    this.gaps.push({ from, to: at, why });
    return from;
  }

  /** The time until now that nobody is seeing, if it is that long already. */
  gapsUntil(now, why) {
    return this.last !== null && now - this.last > BLIND ? [...this.gaps, { from: this.last, to: now, why }] : this.gaps;
  }

  /** Adds what one look, or one edit of ours, found. since is set if it may have happened any time after that. */
  add(at, changes, { you = false, since } = {}) {
    if (!changes.length) return;
    this.batches.unshift({ at, since, you, more: Math.max(0, changes.length - MOST), changes: changes.slice(0, MOST) });
    let n = 0;
    this.batches = this.batches.filter((b) => { n += b.changes.length; return n <= MOST || b === this.batches[0]; });
  }

  /** Every change on its own, newest first. */
  entries(wanted = () => true) {
    return this.batches.flatMap((batch) => batch.changes.filter(wanted).map((change) => ({ batch, change })));
  }

  clear(now) { Object.assign(this, { batches: [], gaps: [], start: now }); }
}

/** Sorts batches into bins columns from one time to another, for a chart: [{added, changed, removed, batch}]. */
export function bins(batches, from, to, columns) {
  const out = new Map();
  for (const b of batches) {
    if (b.at < from || b.at > to) continue;
    const i = Math.min(columns - 1, Math.floor(((b.at - from) / Math.max(1, to - from)) * columns));
    const bin = out.get(i) ?? { i, added: 0, changed: 0, removed: 0, batch: b }; // the newest one, as they come first
    for (const c of b.changes) bin[c.what]++;
    out.set(i, bin);
  }
  return [...out.values()];
}
