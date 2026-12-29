// What the view builder can say with its lists, as Gremlin and back. What it cannot
// read back is not wrong: it stays Gremlin, to edit as text.
import { plural } from '../lib/dom.ts';

/** What a view starts from: a label, and perhaps one property that has to have a value. */
export interface From { kind: 'V' | 'E'; label: string; key?: string; value?: string | number | boolean }

const TEXT = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\$]|\\.)*"`;
const VALUE = String.raw`${TEXT}|-?\d+(?:\.\d+)?|true|false`;
const LABEL_ONLY = new RegExp(String.raw`^g\.([VE])\(\)\.hasLabel\((${TEXT})\)(?:\.has\((${TEXT}),\s*(${VALUE})\))?$`);
const WITH_VALUE = new RegExp(String.raw`^g\.([VE])\(\)\.has\((${TEXT}),\s*(${TEXT}),\s*(${VALUE})\)$`);
const NAMED = new RegExp(String.raw`\.has(?:Label)?\((${TEXT})`);
const EDGES = new RegExp(String.raw`^both\(((?:${TEXT})(?:,\s*(?:${TEXT}))*)\)$`);

export const quote = (s: string) => `'${s.replace(/[\\']/g, '\\$&')}'`;

/** The text in quotes, or null if it has an escape other than for a quote or a backslash. */
const unquote = (s: string) => (/\\[^\\'"]/.test(s.replace(/\\\\/g, '')) ? null : s.slice(1, -1).replace(/\\(.)/g, '$1'));

const valueOf = (s: string) => (/^['"]/.test(s) ? unquote(s) : s === 'true' ? true : s === 'false' ? false : Number(s));

export function startText({ kind, label, key, value }: From): string {
  if (key === undefined || value === undefined || value === '') return `g.${kind}().hasLabel(${quote(label)})`;
  return `g.${kind}().has(${quote(label)}, ${quote(key)}, ${typeof value === 'string' ? quote(value) : String(value)})`;
}

export function readStart(text: string): From | null {
  const m = LABEL_ONLY.exec(text.trim()) ?? WITH_VALUE.exec(text.trim());
  if (!m) return null;
  const [, kind, quoted = '', quotedKey, its] = m;
  const label = unquote(quoted);
  if (label === null) return null;
  const from: From = { kind: kind === 'E' ? 'E' : 'V', label };
  if (quotedKey === undefined || its === undefined) return from;
  const key = unquote(quotedKey);
  const value = valueOf(its);
  return key === null || value === null ? null : { ...from, key, value };
}

/** The label that a traversal names first, for what to suggest with one that readStart cannot read. */
export function labelIn(text: string): Pick<From, 'kind' | 'label'> | null {
  const label = unquote(NAMED.exec(text)?.[1] ?? "''");
  return label ? { kind: text.trim().startsWith('g.E') ? 'E' : 'V', label } : null;
}

/** Which edges to walk: all, or those with these labels, in either direction. */
export type Walk = 'all' | string[];

export const walkText = (walk: Walk) => (walk === 'all' ? 'both()' : walk.length ? `both(${walk.map(quote).join(', ')})` : '');

export function readWalk(text: string): Walk | null {
  const t = text.trim();
  if (!t) return [];
  if (t === 'both()') return 'all';
  const inside = EDGES.exec(t)?.[1];
  if (inside === undefined) return null;
  const labels = (inside.match(new RegExp(TEXT, 'g')) ?? []).map(unquote);
  return labels.every((l) => l !== null) ? labels : null;
}

/** The units of a range, and the minutes in each. */
export const UNITS: Record<string, { name: string; minutes: number }> = {
  m: { name: 'minute', minutes: 1 }, h: { name: 'hour', minutes: 60 }, d: { name: 'day', minutes: 1440 }, w: { name: 'week', minutes: 10_080 }, y: { name: 'year', minutes: 525_600 },
};

const minutes = (range: string) => Number(range.slice(0, -1)) * (UNITS[range.slice(-1)]?.minutes ?? 0);

/** A range such as 7d in words. */
export const inWords = (range: string) => plural(Number(range.slice(0, -1)), UNITS[range.slice(-1)]?.name ?? range);

const BRIEF: Record<string, string> = { m: 'min', h: 'h', d: 'd', w: 'w', y: 'y' };

/** The same for where there is little room: 7 d. */
export const inBrief = (range: string) => `${range.slice(0, -1)} ${BRIEF[range.slice(-1)] ?? range.slice(-1)}`;

/** Each of these ranges once, the shortest first. */
export const byLength = (ranges: string[]) => [...new Set(ranges)].sort((a, b) => minutes(a) - minutes(b));

/** With a range more, or without it if it was there. */
export const toggled = (ranges: string[], range: string) => byLength(ranges.includes(range) ? ranges.filter((r) => r !== range) : [...ranges, range]);

/** A name for a view, while no one has given it one. */
export function nameFor(from: From | null, timed: boolean, taken: string[]): string {
  if (!from) return '';
  const { label, key, value } = from;
  const said = key !== undefined && value !== undefined && value !== '' ? `${label}, ${typeof value === 'string' ? value : `${key} ${String(value)}`}` : label;
  const name = (timed ? `Recent ${said}` : said).slice(0, 56);
  for (let n = 1; ; n++) { const next = n === 1 ? name : `${name} ${n}`; if (!taken.includes(next)) return next; }
}

/** A query of the console as a start: without what only the console needs. */
export const oneLine = (query: string) => query.trim().replace(/\s*\n\s*/g, '').replace(/\.toList\(\)$/, '');
