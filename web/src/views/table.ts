// The table view: the labels on the left, the rows of one on the right.
import { emit, on, save, saved, state } from '../model/state.ts';
import { select } from '../model/scope.ts';
import { nameOf, styleOf } from '../model/look.ts';
import { countLabels } from '../model/catalog.ts';
import { matches, parse } from '../model/query.ts';
import { $, h, maybe, plural, saveFile, swatch } from '../lib/dom.ts';
import { show, text } from '../lib/value.ts';
import type { Query } from '../api.gen.ts';
import type { Element, Key, Value } from '../model/types.ts';

const MAX = 1000;
type Kind = 'v' | 'e';
const view = { kind: 'v' as Kind, label: null as string | null, filter: '', sort: null as string | null, down: false };

// Columns each user hid, by kind and label. in and out are hidden until shown.
const hiddenCols = saved<Record<string, string[]>>('tableColumns', {});
const OFF_AT_FIRST = ['in', 'out'];
let menuOpen = false;
let scrollTo: Key | null = null; // a row to bring into view at the next drawing

export function start() {
  // A row found elsewhere, such as by the search, is listed and brought into view.
  on('selection', (how) => {
    const [only] = state.selection;
    if (!how?.reveal || state.selection.length !== 1 || !only) return;
    const kind: Kind = only.startsWith('v') ? 'v' : 'e';
    const el = mapOf(kind).get(only);
    if (!el) return;
    open(kind, el.label);
    if (view.filter && !matches(el, parse(view.filter))) view.filter = '';
    scrollTo = only;
  });
  on(['data', 'view', 'selection', 'captions'], () => { if (state.view === 'table') render(); });
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (menuOpen && t.isConnected && !t.closest('#view-table .cols')) { menuOpen = false; render(); }
  });
}

/** Lists one label, as when it is chosen on the left. */
export function open(kind: Kind, label: string) {
  if (view.kind !== kind || view.label !== label) Object.assign(view, { kind, label, sort: null });
}

/** Lists only what matches, as the search box finds it, starting with the first label that has any. */
export function filterBy(typed: string) {
  view.filter = typed;
  const q = parse(typed);
  if (count(view.kind, view.label ?? '', q) === 0) {
    const first = (['v', 'e'] as const).flatMap((k) => countLabels(mapOf(k)).filter(([l]) => count(k, l, q) > 0).map(([l]) => [k, l] as const))[0];
    if (first) open(...first);
  }
  if (state.view === 'table') render();
}

const mapOf = (kind: Kind): ReadonlyMap<string, Element> => (kind === 'v' ? state.vertices : state.edges);
const count = (kind: Kind, label: string, q: Query | null) => [...mapOf(kind).values()].filter((el) => el.label === label && (!q || matches(el, q))).length;

const WHOLE = new Set(['byte', 'short', 'int', 'long', 'bigint']);
const NUMERIC = new Set([...WHOLE, 'float', 'double', 'bigdecimal']);

export function compareValues(a: Value | undefined, b: Value | undefined) {
  if (!a || !b) return a ? -1 : b ? 1 : 0; // missing values last
  if (NUMERIC.has(a.t) && NUMERIC.has(b.t) && typeof a.v === 'string' && typeof b.v === 'string') {
    // A JavaScript number cannot tell large whole numbers apart.
    if (WHOLE.has(a.t) && WHOLE.has(b.t)) { const [x, y] = [BigInt(a.v), BigInt(b.v)]; return x < y ? -1 : Number(x > y); }
    return Number(a.v) - Number(b.v) || a.v.localeCompare(b.v);
  }
  return show(a).localeCompare(show(b), undefined, { numeric: true });
}

type Degrees = { out: Map<string, number>; into: Map<string, number> };

/** How many edges go out of and into each vertex. */
function degrees(): Degrees {
  const out = new Map<string, number>();
  const into = new Map<string, number>();
  for (const e of state.edges.values()) {
    out.set(e.from, (out.get(e.from) ?? 0) + 1);
    into.set(e.to, (into.get(e.to) ?? 0) + 1);
  }
  return { out, into };
}

// Property columns carry a prefix, so a property called "id" is not the id.
function cell(el: Element, col: string, deg: Degrees | null): Value | undefined {
  if (col === 'id') return el.id;
  if ('from' in el && col === 'ends') return text(`${nameOf(el.from)} → ${nameOf(el.to)}`);
  if (deg && (col === 'in' || col === 'out')) return { t: 'int', v: String((col === 'in' ? deg.into : deg.out).get(el.key) ?? 0) };
  const values = el.props.filter((p) => p.key === col.slice(1)).map((p) => p.value);
  return values.length > 1 ? { t: 'list', v: values } : values[0];
}

const colName = (c: string) => (c === 'ends' ? 'from → to' : c === 'in' ? 'edges in' : c === 'out' ? 'edges out' : c.replace(/^\./, ''));

function labelList(q: Query | null) {
  const group = (kind: Kind, title: string) => {
    const labels = countLabels(mapOf(kind));
    return [h('h3', {}, title, h('span', { class: 'n' }, mapOf(kind).size.toLocaleString('en'))),
      h('ul', { class: 'labels' }, labels.map(([label, n]) => {
        const shown = q ? count(kind, label, q) : n;
        return h('li', {}, h('button', { class: 'label', 'aria-current': kind === view.kind && label === view.label ? 'true' : undefined, disabled: q !== null && shown === 0,
          onclick: () => { open(kind, label); render(); } },
        kind === 'v' ? swatch(styleOf(label)) : h('span', { class: 'wire' }), h('span', { class: 'name' }, label),
        h('span', { class: 'n' }, q ? `${shown.toLocaleString('en')} of ${n.toLocaleString('en')}` : n.toLocaleString('en'))));
      }))];
  };
  return h('nav', { class: 'table-labels', 'aria-label': 'Labels' }, group('v', 'Vertices'), group('e', 'Edges'));
}

function columnMenu(id: string, cols: string[]) {
  const off = new Set(hiddenCols[id] ?? OFF_AT_FIRST);
  return h('div', { class: 'cols' },
    h('button', { 'aria-expanded': String(menuOpen), onclick: () => { menuOpen = !menuOpen; render(); } }, 'Columns'),
    menuOpen && h('div', { class: 'menu', role: 'group', 'aria-label': 'Columns to show' }, cols.filter((c) => c !== 'id').map((c) => h('label', {},
      h('input', { type: 'checkbox', checked: !off.has(c), onchange: (ev) => {
        if (ev.currentTarget.checked) off.delete(c); else off.add(c);
        hiddenCols[id] = [...off];
        save('tableColumns', hiddenCols);
        render();
      } }), colName(c)))));
}

export function csv(rows: Element[], cols: string[], deg: Degrees | null) {
  const quote = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [cols.map(colName), ...rows.map((el) => cols.map((c) => { const v = cell(el, c, deg); return v ? show(v) : ''; }))];
  return `${lines.map((l) => l.map(quote).join(',')).join('\r\n')}\r\n`;
}

/** The label to list: the one chosen, while it is still there, else the first. */
function settle() {
  if (countLabels(mapOf(view.kind)).some(([l]) => l === view.label)) return;
  if (!countLabels(mapOf(view.kind)).length && mapOf(view.kind === 'v' ? 'e' : 'v').size) view.kind = view.kind === 'v' ? 'e' : 'v';
  view.label = countLabels(mapOf(view.kind))[0]?.[0] ?? null;
}

type Listing = { q: Query | null; all: Element[]; rows: Element[]; id: string; cols: string[]; shown: string[]; deg: Degrees | null };

/** The rows of the label listed, filtered and sorted, and the columns. */
function listing(): Listing {
  const q = view.filter.trim() ? parse(view.filter) : null;
  const all = [...mapOf(view.kind).values()].filter((el) => el.label === view.label);
  const rows = all.filter((el) => !q || matches(el, q));
  const keys = [...new Set(all.flatMap((el) => el.props.map((p) => p.key)))].sort();
  const id = `${view.kind}:${view.label ?? ''}`;
  const cols = ['id', ...(view.kind === 'e' ? ['ends'] : []), ...keys.map((k) => `.${k}`), ...(view.kind === 'v' ? ['in', 'out'] : [])];
  const off = new Set(hiddenCols[id] ?? OFF_AT_FIRST);
  const shown = cols.filter((c) => !off.has(c));
  const by = view.sort;
  const deg = view.kind === 'v' && [...shown, by].some((c) => c === 'in' || c === 'out') ? degrees() : null;
  if (by && cols.includes(by)) {
    const way = view.down ? -1 : 1;
    rows.sort((a, b) => {
      const [x, y] = [cell(a, by, deg), cell(b, by, deg)];
      return !x || !y ? compareValues(x, y) : way * compareValues(x, y);
    });
  }
  return { q, all, rows, id, cols, shown, deg };
}

function countText({ q, all, rows }: Listing) {
  if (rows.length > MAX) return `First ${MAX.toLocaleString('en')} of ${plural(rows.length, 'row')}`;
  return q ? `${rows.length.toLocaleString('en')} of ${plural(all.length, 'row')}` : plural(rows.length, 'row');
}

function bar(l: Listing) {
  const label = view.label;
  return h('div', { class: 'bar' },
    h('h2', {}, label ?? ''),
    h('input', { id: 'table-filter', type: 'search', placeholder: 'Filter rows, as in the search', 'aria-label': 'Filter rows', value: view.filter, oninput: (ev) => { view.filter = ev.currentTarget.value; render(); } }),
    h('span', { class: 'quiet' }, countText(l), state.partial && ' among the loaded part of the graph'),
    h('span', { class: 'grow' }),
    label && !state.info.readOnly && view.kind === 'v' && h('button', { onclick: () => emit('new-vertex', { label }) }, `New ${label}`),
    label && columnMenu(l.id, l.cols),
    label && h('button', { title: 'Download these rows and columns', onclick: () => saveFile(`${label}.csv`, csv(l.rows, l.shown, l.deg)) }, 'Export CSV'));
}

function td(el: Element, c: string, deg: Degrees | null) {
  if (c === 'ends' && 'from' in el) return h('td', { class: 'link-ends' }, nameOf(el.from), h('span', { class: 'arrow' }, ' → '), nameOf(el.to));
  const v = cell(el, c, deg);
  return h('td', { class: v && NUMERIC.has(v.t) ? 'num' : undefined, title: v ? `${show(v)} (${v.t})` : undefined }, v ? show(v) : h('span', { class: 'none' }, '–'));
}

function grid({ all, rows, shown, deg }: Listing) {
  if (all.length === 0) return h('p', { class: 'quiet pad' }, 'Nothing to list yet.');
  const chosen = new Set<string>(state.selection);
  const arrow = (c: string) => (view.sort === c ? (view.down ? ' ↓' : ' ↑') : '');
  return h('table', {},
    h('thead', {}, h('tr', {}, shown.map((c) => h('th', { 'aria-sort': view.sort === c ? (view.down ? 'descending' : 'ascending') : undefined },
      h('button', { onclick: () => { view.down = view.sort === c && !view.down; view.sort = c; render(); } }, colName(c), arrow(c)))))),
    h('tbody', {}, rows.slice(0, MAX).map((el) => h('tr', { class: chosen.has(el.key) ? 'on' : undefined, tabIndex: 0, 'data-key': el.key,
      onclick: () => select([el.key]), onkeydown: (ev) => { if (ev.key === 'Enter') select([el.key]); } },
    shown.map((c) => td(el, c, deg))))));
}

function render() {
  settle();
  const l = listing();
  const root = $('#view-table');
  const old = root.querySelector('.scroll');
  const scroll = old ? [old.scrollLeft, old.scrollTop] as const : [0, 0] as const;
  const filter = maybe<HTMLInputElement>('#table-filter');
  const typing = filter && document.activeElement === filter ? filter.selectionStart : null;
  root.replaceChildren(labelList(l.q), h('section', { class: 'rows' }, bar(l), h('div', { class: 'scroll' }, grid(l))));
  root.querySelector('.scroll')?.scrollTo(...scroll);
  if (scrollTo) { root.querySelector(`tr[data-key="${CSS.escape(scrollTo)}"]`)?.scrollIntoView({ block: 'center' }); scrollTo = null; }
  if (typing !== null) { const f = $<HTMLInputElement>('#table-filter'); f.focus(); f.setSelectionRange(typing, typing); }
}
