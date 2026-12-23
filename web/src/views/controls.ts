// What the view builder is made of: its controls, and what it asks the graph to fill them.
import { byLength, inWords, quote, toggled, UNITS, type From, type Walk } from '../model/build.ts';
import { tryOut } from '../model/own.ts';
import { state } from '../model/state.ts';
import type { Time } from '../model/times.ts';
import { post } from '../lib/api.ts';
import { h, plural, type Child } from '../lib/dom.ts';
import { show } from '../lib/value.ts';
import { valueBox } from './value-box.ts';
import type { LabelInfo, Value, View } from '../api.gen.ts';

const LISTED = 500; // values to choose from; with more, one types
let asks = 0; // for values
let last: { query: string; items: Value[] } = { query: '', items: [] }; // what was read, since a form is drawn more than once

/** Asks the graph something that only helps to choose. It must not change a thing, and may fail. */
export async function peek(query: string) {
  try { return (await post('console', { query: `g.withStrategies(ReadOnlyStrategy).${query}` })).items; } catch { return []; }
}

/** Says that something is still being read. */
export const wait = (text: string) => h('span', { class: 'wait', role: 'status' }, h('span', { class: 'spinner small', 'aria-hidden': 'true' }), text);

export const chip = (key: string, on: boolean, onclick: () => void, ...text: Child[]) => h('button', { type: 'button', class: 'pick', 'data-key': key, 'aria-pressed': String(on), onclick }, ...text);

/** A length of time that is not one of the usual ones: it is there until one takes it away. */
const removable = (range: string, onclick: () => void) => h('span', { class: 'custom' }, h('span', {}, inWords(range)),
  h('button', { type: 'button', title: 'Take this length away', 'aria-label': `Remove ${inWords(range)}`, onclick }, '×'));

export const option = (value: string, text: string, selected: boolean) => h('option', { value, selected }, text);

/** The value that the chosen property has to have: from a list of those in the graph, or typed if there are many. */
export async function chooseValue(place: Element, its: From, key: string, info: LabelInfo | undefined, chosen: (value: From['value']) => void) {
  const ask = ++asks;
  const types = Object.keys(info?.props.find((p) => p.key === key)?.types ?? {});
  const read = (text: string): From['value'] => ((types.length ? types.includes('string') : typeof its.value === 'string') ? text
    : /^(true|false)$/.test(text) ? text === 'true' : /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text);
  const set = (text: string) => { chosen(text === '' ? '' : read(text)); };
  const now = its.key === key ? String(its.value ?? '') : '';
  const about = { 'data-key': 'value', 'aria-label': `Value of ${key}`, required: true };
  const typed = (values: string[], value: string) => valueBox(its, key, values, value, set);
  const is = h('span', { class: 'quiet' }, 'is');
  const query = `${its.kind}().hasLabel(${quote(its.label)}).limit(2000).values(${quote(key)}).dedup().limit(${LISTED + 1})`;
  if (query !== last.query) {
    place.replaceChildren(is, h('select', { ...about, disabled: true }, option('', now || '…', true)), wait('Reading the values…'));
    const items = await peek(query);
    last = { query, items };
  }
  const { items } = last;
  if (ask !== asks) return; // it is about another property by now
  const values = [...new Set(items.map(show))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!values.length || values.length > LISTED || values.some((v) => v.length > 80)) { place.replaceChildren(is, typed(values, now)); return; }
  if (now && !values.includes(now)) values.unshift(now);
  const choice = h('select', { ...about, onchange: () => {
    if (choice.value !== '\n') { set(choice.value); return; }
    set('');
    place.replaceChildren(is, typed(values, ''));
    place.querySelector('input')?.focus();
  } }, option('', 'choose one', !now), values.map((v) => option(v, v || '(empty)', v === now)), option('\n', 'Another value…', false));
  place.replaceChildren(is, choice);
}

/** Reads what a view gives, without keeping it, and says how much that is. */
export async function previewOf(v: View): Promise<Child[]> {
  const got = (await tryOut({ ...v, name: v.name || 'Preview' }))?.data;
  if (!got) return [];
  const labels = new Map<string, number>();
  for (const { label } of got.vertices) labels.set(label, (labels.get(label) ?? 0) + 1);
  const [first] = v.ranges ?? [];
  return [h('strong', {}, `${plural(got.vertices.length, 'vertex', 'vertices')} and ${plural(got.edges.length, 'edge')}`), first && `in the last ${inWords(first)}`,
    [...labels].sort((a, b) => b[1] - a[1]).map(([l, n]) => h('span', {}, `${l} `, h('span', { class: 'n' }, n.toLocaleString('en')))),
    got.truncated && h('span', { class: 'warn' }, `Full: there is more than the limit of ${state.info.limit.toLocaleString('en')} vertices.`)];
}

const PRESETS = ['1h', '6h', '1d', '7d', '30d', '1y'];

/** How far back one can look: the usual lengths to switch on and off, and any other to add and take away. */
export function lengths(ranges: string[], change: (next: string[]) => void): Child[] {
  const flip = (r: string) => () => { change(toggled(ranges, r)); };
  const n = h('input', { type: 'number', min: '1', max: '999', 'data-key': 'n', 'aria-label': 'Another length', placeholder: '12', onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } } });
  const unit = h('select', { 'data-key': 'unit', 'aria-label': 'Unit' }, Object.entries(UNITS).map(([u, { name }]) => option(u, `${name}s`, u === 'h')));
  const add = () => { const r = `${String(Math.trunc(Number(n.value)))}${unit.value}`; if (Number(n.value) >= 1 && !ranges.includes(r)) flip(r)(); };
  const [first] = ranges;
  return [byLength([...PRESETS, ...ranges]).map((r) => (PRESETS.includes(r) ? chip(r, ranges.includes(r), flip(r), inWords(r)) : removable(r, flip(r)))),
    h('span', { class: 'add' }, n, unit, h('button', { type: 'button', 'data-key': 'add', onclick: add }, 'Add')),
    h('small', {}, first ? `Each is a button above the graph. The view opens with ${inWords(first)}.` : 'Choose at least one.')];
}

/** Fills a row, and puts the focus back on what took the place of the control that had it. */
export function fillRow(row: HTMLElement, label: string, side: Child, ...children: Child[]) {
  const had = row.contains(document.activeElement) ? document.activeElement?.getAttribute('data-key') : null;
  row.replaceChildren(h('span', { class: 'what' }, label), h('div', { class: 'how' }, ...children), ...h('div', {}, side).childNodes);
  if (had) row.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus();
}

/** The edges to walk: all, none, or some of these labels, each with what is at the other end. */
export function edgeChoice(walk: Walk, labels: Map<string, Set<string>>, change: (next: Walk) => void): Child[] {
  const some = walk === 'all' ? [] : walk;
  const all = new Map([...labels, ...some.filter((l) => !labels.has(l)).map((l) => [l, new Set<string>()] as const)]);
  const ends = (there: Set<string>) => there.size > 0 && [' ', h('span', { class: 'to' }, [...there].slice(0, 3).join(', ') + (there.size > 3 ? '…' : ''))];
  return [chip('all', walk === 'all', () => { change('all'); }, 'All'), chip('none', walk !== 'all' && !walk.length, () => { change([]); }, 'None'),
    [...all].map(([l, there]) => chip(`edge ${l}`, some.includes(l), () => { change(some.includes(l) ? some.filter((x) => x !== l) : [...some, l]); }, l, ends(there)))];
}

/** What to say about the property that says when: key, or none yet. */
export function timeHint(found: Time[], key: string, typed: boolean, label = 'these') {
  const known = found.find((t) => t.key === key);
  if (known) return known.how.endsWith('1970') ? `In ${known.how}.` : '';
  if (typed) return 'A date, seconds or milliseconds since 1970, or text such as 2026-06-22T10:52:00Z.';
  if (key) return '';
  return found.length ? `${found.map((t) => t.key).join(', ')} can say when: choose one to see only what is recent.` : `No property of ${label} looks like a time.`;
}

export const timeOption = ({ key, at }: Time, chosen: boolean) => option(key, `${key}: ${at.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short', hour12: false })}`, chosen);

/** Calls fn once nothing asked for it for a while, as when one stops typing. */
export function later(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => { clearTimeout(timer); timer = setTimeout(fn, ms); };
}
