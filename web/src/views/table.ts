// The table of one label.
import { on, state } from '../model/state.ts';
import { select } from '../model/scope.ts';
import { nameOf } from '../model/look.ts';
import { countLabels } from '../model/catalog.ts';
import { matches, parse } from '../model/query.ts';
import { $, h, maybe, plural } from '../lib/dom.ts';
import { show, text } from '../lib/value.ts';
import type { Element, Value } from '../model/types.ts';

const MAX = 1000;
const view = { kind: 'v' as 'v' | 'e', label: null as string | null, filter: '', sort: null as string | null, down: false };

export function start() {
  on(['data', 'view', 'selection'], () => { if (state.view === 'table') render(); });
}

export function open(kind: 'v' | 'e', label: string) { Object.assign(view, { kind, label, sort: null }); }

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

// Property columns carry a prefix, so a property called "id" is not the id.
function cell(el: Element, col: string): Value | undefined {
  if (col === 'id') return el.id;
  if ('from' in el && (col === 'from' || col === 'to')) return text(nameOf(el[col]));
  const values = el.props.filter((p) => p.key === col.slice(1)).map((p) => p.value);
  return values.length > 1 ? { t: 'list', v: values } : values[0];
}

function render() {
  const map: ReadonlyMap<string, Element> = view.kind === 'v' ? state.vertices : state.edges;
  const labels = countLabels(map);
  if (!labels.some(([l]) => l === view.label)) view.label = labels[0]?.[0] ?? null;
  const q = view.filter.trim() ? parse(view.filter) : null;
  const all = [...map.values()].filter((el) => el.label === view.label);
  const rows = all.filter((el) => !q || matches(el, q));
  const keys = [...new Set(all.flatMap((el) => el.props.map((p) => p.key)))].sort();
  const cols = ['id', ...(view.kind === 'e' ? ['from', 'to'] : []), ...keys.map((k) => `.${k}`)];
  const by = view.sort;
  if (by && cols.includes(by)) {
    rows.sort((a, b) => {
      const [x, y] = [cell(a, by), cell(b, by)];
      return !x || !y ? compareValues(x, y) : (view.down ? -1 : 1) * compareValues(x, y);
    });
  }
  const root = $('#view-table');
  const old = root.querySelector('.scroll');
  const scroll = old ? [old.scrollLeft, old.scrollTop] as const : [0, 0] as const;
  const filter = maybe<HTMLInputElement>('#table-filter');
  const typing = filter && document.activeElement === filter ? filter.selectionStart : null;
  const chosen = new Set<string>(state.selection);
  const groups = [['v', 'Vertices', state.vertices], ['e', 'Edges', state.edges]] as const;
  root.replaceChildren(
    h('div', { class: 'bar' },
      h('select', { 'aria-label': 'What to list', onchange: (ev) => { const v = ev.currentTarget.value; view.kind = v[0] === 'e' ? 'e' : 'v'; view.label = v.slice(2); view.sort = null; render(); } },
        groups.map(([k, title, m]) => h('optgroup', { label: title },
          countLabels(m).map(([l, n]) => h('option', { value: `${k}:${l}`, selected: k === view.kind && l === view.label }, `${l} (${n})`))))),
      h('input', { id: 'table-filter', type: 'search', placeholder: 'Filter rows', 'aria-label': 'Filter rows', value: view.filter, oninput: (ev) => { view.filter = ev.currentTarget.value; render(); } }),
      h('span', { class: 'quiet' }, rows.length > MAX ? `First ${MAX.toLocaleString('en')} of ${plural(rows.length, 'row')}` : plural(rows.length, 'row'), state.partial && ' among the loaded part of the graph')),
    h('div', { class: 'scroll' }, all.length === 0 ? h('p', { class: 'quiet pad' }, 'Nothing to list yet.') : h('table', {},
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', { 'aria-sort': view.sort === c ? (view.down ? 'descending' : 'ascending') : undefined },
        h('button', { onclick: () => { view.down = view.sort === c && !view.down; view.sort = c; render(); } }, c.replace(/^\./, ''), view.sort === c ? (view.down ? ' ↓' : ' ↑') : ''))))),
      h('tbody', {}, rows.slice(0, MAX).map((el) => h('tr', { class: chosen.has(el.key) ? 'on' : undefined, tabIndex: 0,
        onclick: () => select([el.key], { reveal: true }), onkeydown: (ev) => { if (ev.key === 'Enter') select([el.key], { reveal: true }); } },
      cols.map((c) => { const v = cell(el, c); return h('td', { class: v && NUMERIC.has(v.t) ? 'num' : undefined, title: v ? `${show(v)} (${v.t})` : undefined }, v ? show(v) : h('span', { class: 'none' }, '–')); })))))));
  root.querySelector('.scroll')?.scrollTo(...scroll);
  if (typing !== null) { const f = $<HTMLInputElement>('#table-filter'); f.focus(); f.setSelectionRange(typing, typing); }
}
