// Which properties say when something was: dates, text that starts with one, and
// seconds or milliseconds since 1970, as internal/gremlin/view.go reads them.
import type { Value } from './types.ts';

const DATE = /^\d{4}-\d\d-\d\d/;
const NUMBERS = new Set(['int', 'long', 'double']);
const MILLIS = 100_000_000_000; // below any time of this century in milliseconds, and above any in seconds
const [FROM, TO] = [Date.UTC(1990), Date.UTC(2100)];

export interface Time { key: string; how: string; at: Date }

/** When a value was, and how it says so, if it can be a time. */
function read({ t, v }: Value): { how: string; at: Date } | null {
  if (typeof v !== 'string') return null;
  if (NUMBERS.has(t)) {
    const n = Number(v);
    const ms = n < MILLIS ? n * 1000 : n;
    // Any number could be one, so take only what falls in our time.
    return Number.isInteger(n) && ms >= FROM && ms < TO ? { how: n < MILLIS ? 'seconds since 1970' : 'milliseconds since 1970', at: new Date(ms) } : null;
  }
  const at = new Date(v);
  if (Number.isNaN(at.getTime()) || !DATE.test(v)) return null;
  return t === 'date' ? { how: 'date', at } : t === 'string' ? { how: 'text', at } : null;
}

/** The properties that are a time wherever these have them, dates before numbers. Each is a map, as valueMap() gives. */
export function timesIn(items: Value[]): Time[] {
  const seen = new Map<string, Time | null>();
  for (const item of items) {
    if (item.t !== 'map') continue;
    for (const [k, value] of item.v) {
      const one = value.t === 'list' ? value.v[0] : value; // vertices have lists
      const time = one && read(one);
      if (k.t !== 'string') continue;
      const key = k.v;
      const before = seen.get(key);
      if (before === null) continue;
      seen.set(key, time && (!before || before.how === time.how) ? before ?? { key, ...time } : null);
    }
  }
  const number = (x: Time) => Number(x.how.endsWith('1970'));
  return [...seen.values()].filter((x) => x !== null).sort((a, b) => number(a) - number(b) || a.key.localeCompare(b.key));
}
