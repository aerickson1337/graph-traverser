import { state, on, countLabels, select, nameOf, matches } from './store.js';
import { $, h, plural } from './ui.js';
import { show } from './value.js';

const MAX = 1000;
const view = { kind: 'v', label: null, filter: '', sort: null, down: false };

let goToGraph = () => {};

/** viewInGraph is called with the key of the row to show there. */
export function start(viewInGraph) {
  goToGraph = viewInGraph;
  on((what) => {
    if (state.view !== 'table') return;
    if (what === 'data' || what === 'view' || what === 'selection') render();
  });
}

export function open(kind, label) { Object.assign(view, { kind, label, sort: null }); }

const NUMERIC = new Set(['byte', 'short', 'int', 'long', 'float', 'double', 'bigint', 'bigdecimal']);

function compare(a, b) {
  if (!a || !b) return a ? -1 : b ? 1 : 0; // missing values last
  if (NUMERIC.has(a.t) && NUMERIC.has(b.t)) return Number(a.v) - Number(b.v) || a.v.localeCompare(b.v);
  return show(a).localeCompare(show(b), undefined, { numeric: true });
}

function render() {
  const map = view.kind === 'v' ? state.vertices : state.edges;
  const labels = countLabels(map);
  if (!labels.some(([l]) => l === view.label)) view.label = labels[0]?.[0] ?? null;
  const q = view.filter.trim().toLowerCase();
  const all = [...map.values()].filter((el) => el.label === view.label);
  const rows = all.filter((el) => !q || matches(el, q));
  const keys = [...new Set(all.flatMap((el) => el.props.map((p) => p.key)))].sort();
  const cell = (el, col) => {
    if (col === 'id') return el.id;
    if (col === 'from' || col === 'to') return { t: 'string', v: nameOf(el[col]) };
    const values = el.props.filter((p) => p.key === col.slice(1)).map((p) => p.value);
    return values.length > 1 ? { t: 'list', v: values } : values[0];
  };
  // Property columns carry a prefix, so a property called "id" is not the id.
  const cols = ['id', ...(view.kind === 'e' ? ['from', 'to'] : []), ...keys.map((k) => `.${k}`)];
  if (view.sort && cols.includes(view.sort)) {
    rows.sort((a, b) => {
      const [x, y] = [cell(a, view.sort), cell(b, view.sort)];
      return !x || !y ? compare(x, y) : (view.down ? -1 : 1) * compare(x, y);
    });
  }
  const root = $('#view-table');
  const old = root.querySelector('.scroll');
  const scroll = old ? [old.scrollLeft, old.scrollTop] : [0, 0];
  const typing = document.activeElement?.id === 'table-filter' ? document.activeElement.selectionStart : null;
  const chosen = new Set(state.selection);
  root.replaceChildren(
    h('div', { class: 'bar' },
      h('select', { 'aria-label': 'What to list', onchange: (ev) => { view.kind = ev.target.value[0]; view.label = ev.target.value.slice(2); view.sort = null; render(); } },
        [['v', 'Vertices', state.vertices], ['e', 'Edges', state.edges]].map(([k, title, m]) => h('optgroup', { label: title },
          countLabels(m).map(([l, n]) => h('option', { value: `${k}:${l}`, selected: k === view.kind && l === view.label }, `${l} (${n})`))))),
      h('input', { id: 'table-filter', type: 'search', placeholder: 'Filter rows', 'aria-label': 'Filter rows', value: view.filter, oninput: (ev) => { view.filter = ev.target.value; render(); } }),
      h('span', { class: 'quiet' }, rows.length > MAX ? `First ${MAX.toLocaleString('en')} of ${plural(rows.length, 'row')}` : plural(rows.length, 'row'), state.partial && ' among the loaded part of the graph')),
    h('div', { class: 'scroll' }, all.length === 0 ? h('p', { class: 'quiet pad' }, 'Nothing to list yet.') : h('table', {},
      h('thead', {}, h('tr', {}, h('th', { class: 'go' }), cols.map((c) => h('th', { 'aria-sort': view.sort === c ? (view.down ? 'descending' : 'ascending') : undefined },
        h('button', { onclick: () => { view.down = view.sort === c && !view.down; view.sort = c; render(); } }, c.replace(/^\./, ''), view.sort === c ? (view.down ? ' ↓' : ' ↑') : ''))))),
      h('tbody', {}, rows.slice(0, MAX).map((el) => h('tr', { class: chosen.has(el.key) ? 'on' : undefined, tabIndex: 0,
        onclick: () => select([el.key], { reveal: true }), onkeydown: (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'TR') select([el.key], { reveal: true }); } },
      h('td', { class: 'go' }, h('button', { title: view.kind === 'v' ? 'Show it with its neighbors in the graph' : 'Show it with its ends in the graph',
        onclick: (ev) => { ev.stopPropagation(); goToGraph(el.key); } }, 'View in graph')),
      cols.map((c) => { const v = cell(el, c); return h('td', { class: v && NUMERIC.has(v.t) ? 'num' : undefined, title: v ? `${show(v)} (${v.t})` : undefined }, v ? show(v) : h('span', { class: 'none' }, '–')); })))))));
  root.querySelector('.scroll').scrollTo(...scroll);
  if (typing !== null) { const f = $('#table-filter'); f.focus(); f.setSelectionRange(typing, typing); }
}
