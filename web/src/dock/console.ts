// The Gremlin console. The viewer may be started without one, and a read-only one always is.
import { save, saved, setView, state } from '../model/state.ts';
import { refresh } from '../model/sync.ts';
import { before, bring, goOn, select, showOnly } from '../model/scope.ts';
import { post } from '../lib/api.ts';
import { $, during, h, messageOf, oops, plural } from '../lib/dom.ts';
import { suggestions } from './suggest.ts';
import { newView } from '../views/manage.ts';
import { keyOf, plain, show } from '../lib/value.ts';
import type { ScriptResult } from '../api.gen.ts';
import type { Value, VKey } from '../model/types.ts';

const history = saved<string[]>('history', []);
let at = history.length;
let built = false;
let asJSON = false;
let last: ScriptResult | null = null;

const EXAMPLES = ["g.V().hasLabel('person').valueMap(true).limit(20)", 'g.V().groupCount().by(label)', 'g.V().not(both())', 'g.E().limit(20)'];

const queryBox = () => $<HTMLTextAreaElement>('#query');

export const focusConsole = () => queryBox().focus();

export function buildConsole() {
  if (built) return;
  built = true;
  const query = h('textarea', { id: 'query', rows: 3, spellcheck: 'false', 'aria-label': 'Gremlin query', placeholder: 'g.V().limit(20)', onkeydown: (ev) => {
    if (suggested(ev)) return;
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); void run(); }
    const atStart = query.selectionStart === 0 && query.selectionEnd === 0;
    const atEnd = query.selectionStart === query.value.length;
    if (ev.key === 'ArrowUp' && atStart && at > 0) { ev.preventDefault(); at--; query.value = history[at] ?? ''; query.setSelectionRange(0, 0); }
    if (ev.key === 'ArrowDown' && atEnd && at < history.length) { ev.preventDefault(); at++; query.value = history[at] ?? ''; }
  } });
  const ask = h('div', { class: 'ask' }, query, h('div', { class: 'side' }, h('button', { id: 'run', class: 'primary', onclick: run, title: 'Ctrl+Enter' }, 'Run'), h('kbd', {}, 'Ctrl ⏎'),
    h('button', { id: 'save-view', title: 'Name what this query gives, to open it again later', onclick: () => newView(query.value) }, 'Save as view')));
  const suggested = suggestions(query, ask);
  $('#console').append(
    h('div', { class: 'dock-head' }, h('strong', {}, 'Console'), h('div', { class: 'tools' }, h('select', { id: 'examples', 'aria-label': 'Earlier queries and examples', onfocus: offer, onchange: (ev) => { query.value = ev.currentTarget.value; ev.currentTarget.value = ''; query.focus(); } }))),
    ask,
    h('div', { id: 'results', 'aria-live': 'polite' }, h('p', { class: 'quiet' }, 'Ctrl+Enter runs the query. Ctrl+Space suggests steps, labels and keys. ↑ at the start of the box brings back earlier ones.',
      state.info.console === 'traversals' && ' This viewer runs traversals only, no other Groovy.')));
  offer();
}

/** Fills the list of queries to pick from. */
function offer() {
  const group = (label: string, queries: string[]) => (queries.length ? [h('optgroup', { label }, queries.map((q) => h('option', { value: q }, q.length > 70 ? `${q.slice(0, 69)}…` : q)))] : []);
  $('#examples').replaceChildren(h('option', { value: '' }, 'Queries'), ...group('Earlier', history.slice(-12).reverse()), ...group('Examples', EXAMPLES));
}

async function run() {
  const query = queryBox().value.trim();
  const button = $<HTMLButtonElement>('#run');
  if (!query || button.disabled) return;
  if (history.at(-1) !== query) { history.push(query); history.splice(0, history.length - 100); save('history', history); }
  at = history.length;
  button.disabled = true;
  $('#results').replaceChildren(h('p', { class: 'quiet running' }, h('span', { class: 'spinner small', 'aria-hidden': 'true' }), 'Running…'));
  try {
    last = await post('console', { query });
    draw();
    void refresh(); // the script may have changed something
  } catch (e) {
    $('#results').replaceChildren(h('pre', { class: 'error' }, messageOf(e)));
  } finally { button.disabled = false; }
}

/** Every vertex a result mentions, looking inside paths, lists and maps. */
function vertexIds(items: Value[]) {
  const out = new Map<string, Value>();
  const walk = (v: Value) => {
    if (v.t === 'vertex') out.set(keyOf(v.v.id), v.v.id);
    else if (v.t === 'edge') [v.v.out, v.v.in].forEach((id) => out.set(keyOf(id), id));
    else if (v.t === 'map') v.v.forEach((pair) => pair.forEach(walk));
    else if (Array.isArray(v.v)) v.v.forEach(walk);
  };
  items.forEach(walk);
  return [...out.values()];
}

async function showOnGraph(ids: Value[]) {
  const keys = ids.map((id): VKey => `v:${keyOf(id)}`);
  const step = before();
  try {
    if (state.partial && keys.some((k) => !state.vertices.has(k))) await during('Loading the result…', bring(step, ids));
    else await during('Loading the result…', refresh());
    goOn(step);
  } catch (e) { oops(e); return; }
  setView('graph');
  showOnly(keys.filter((k) => state.vertices.has(k)), step);
  if (keys.length === 1) select(keys);
}

function draw() {
  if (!last) return;
  const { items, total, truncated, millis } = last;
  const ids = vertexIds(items);
  const head = h('div', { class: 'bar' },
    h('span', { class: 'quiet' }, `${truncated ? `First ${items.length.toLocaleString('en')} of ` : ''}${plural(total, 'result')} in ${millis} ms`),
    items.length > 0 && h('button', { class: 'link', onclick: () => { asJSON = !asJSON; draw(); } }, asJSON ? 'Show as rows' : 'Show as JSON'),
    ids.length > 0 && h('button', { class: 'link', onclick: () => showOnGraph(ids) }, `Show ${plural(ids.length, 'vertex', 'vertices')} on the graph`));
  $('#results').replaceChildren(head, !items.length ? '' : asJSON ? h('pre', {}, JSON.stringify(items.map(plain), null, 2)) : rows(items));
}

function rows(items: Value[]) {
  const maps = items.flatMap((i) => (i.t === 'map' ? [i.v] : []));
  if (maps.length === items.length) {
    const cols = new Map(maps.flatMap((m) => m.map(([k]) => [keyOf(k), show(k)] as const)));
    if (cols.size <= 30) {
      return h('table', {}, h('thead', {}, h('tr', {}, [...cols.values()].map((c) => h('th', {}, c)))),
        h('tbody', {}, maps.map((pairs) => { const m = new Map(pairs.map(([k, v]) => [keyOf(k), v])); return h('tr', {}, [...cols.keys()].map((c) => { const v = m.get(c); return h('td', {}, v ? show(v) : h('span', { class: 'none' }, '–')); })); })));
    }
  }
  return h('table', {}, h('tbody', {}, items.map((i, n) => h('tr', {}, h('td', { class: 'num quiet' }, String(n + 1)), h('td', {}, show(i)), h('td', { class: 'quiet' }, i.t)))));
}
