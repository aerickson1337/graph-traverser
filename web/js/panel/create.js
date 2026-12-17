// The forms for a new vertex and a new edge.
import { element, emit, isVertex, setView, state } from '../model/state.js';
import { putEdge, putVertex } from '../model/sync.js';
import { select } from '../model/scope.js';
import { countLabels, keysFor } from '../model/catalog.js';
import { post } from '../lib/api.js';
import { $, h, toast } from '../lib/dom.js';
import { TYPES } from '../lib/value.js';
import { fromText } from '../lib/parse.js';
import { startConnect, stopConnect } from '../graph/connect.js';
import { endsOf, pane } from './parts.js';
import { readRows, rowList, suggest, toRow } from './properties.js';

let mode = null; // {kind: 'vertex'|'edge', rows, label, ...} while something is being made

export const creating = () => mode !== null;
export const drawForm = () => (mode.kind === 'vertex' ? drawNewVertex : drawNewEdge)();

/** Leaves the form without a word, because something else was selected. */
export function leave() {
  mode = null;
  stopConnect();
}

export function newVertex({ at, copy } = {}) {
  if (state.info.readOnly) return;
  stopConnect();
  const label = copy?.label ?? countLabels(state.vertices)[0]?.[0] ?? '';
  mode = { kind: 'vertex', at, label, id: '', idType: 'string', rows: copy ? copyRows(copy) : suggest('vertex', label) };
  if (state.selection.length) { state.selection = []; emit('selection'); } else emit('panel');
  $('#right [name=label]')?.focus();
}

/** The properties of an element as new ones, but for those of a type that cannot be written. */
function copyRows(el) {
  const left = el.props.filter((p) => !TYPES.includes(p.value.t)).map((p) => p.key);
  if (left.length) toast(`Not copied, because the viewer cannot read the type: ${left.join(', ')}.`, 'error');
  return el.props.filter((p) => TYPES.includes(p.value.t)).map((p) => ({ ...toRow(p), id: undefined, isNew: true }));
}

function labelInput(kind, list) {
  return h('label', { class: 'field' }, 'Label',
    h('input', { name: 'label', value: mode.label, placeholder: kind === 'edge' ? 'such as knows' : 'such as person',
      onkeydown: (ev) => { if (ev.key === 'Enter') create(kind); }, list: 'known-labels', spellcheck: 'false', autocomplete: 'off', oninput: (ev) => {
      mode.label = ev.target.value;
      // Offer the properties other elements with this label have, unless some are filled in.
      if (mode.rows.every((r) => r.untouched) && keysFor(kind, mode.label).length) { mode.rows.splice(0, mode.rows.length, ...suggest(kind, mode.label)); mode.list.redraw(); }
    } }),
    h('datalist', { id: 'known-labels' }, list.map(([l]) => h('option', { value: l }))));
}

const idInput = () => h('details', {}, h('summary', {}, 'Choose the id yourself'),
  h('div', { class: 'row' }, h('input', { 'aria-label': 'Id', value: mode.id, oninput: (ev) => { mode.id = ev.target.value; } }),
    h('select', { 'aria-label': 'Id type', onchange: (ev) => { mode.idType = ev.target.value; } }, ['string', 'long', 'int', 'uuid'].map((t) => h('option', { selected: t === mode.idType }, t)))),
  h('p', { class: 'quiet' }, 'The graph picks one if this is empty.'));

export function cancel() {
  leave();
  emit('panel');
}

function drawNewVertex() {
  mode.list = rowList(mode.rows, { kind: 'vertex', label: () => mode.label, changed: () => {} });
  pane().replaceChildren(h('h2', {}, 'New vertex'), labelInput('vertex', countLabels(state.vertices)), h('h3', {}, 'Properties'), mode.list, idInput(),
    h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel'), h('button', { class: 'primary', onclick: () => create('vertex') }, 'Create')));
}

async function create(path) {
  const current = mode;
  const props = readRows(current.rows);
  if (!props) { current.list.redraw(); return; }
  if (!current.label.trim()) { toast('Give it a label first.', 'error'); $('#right [name=label]')?.focus(); return; }
  try {
    const id = current.id.trim() ? fromText(current.idType, current.id.trim()) : undefined;
    const body = { id, label: current.label, props };
    if (path === 'edge') Object.assign(body, { out: element(current.from).id, in: element(current.to).id });
    const made = await post(path, body);
    const key = path === 'vertex' ? putVertex(made, current.at) : putEdge(made);
    mode = null;
    select([key], { reveal: !current.at });
  } catch (e) { toast(e.message, 'error'); }
}

export function connect(from) {
  if (state.info.readOnly || !from || !isVertex(from)) return;
  setView('graph');
  mode = { kind: 'edge', from, to: null, label: '', id: '', idType: 'string', rows: [] };
  startConnect(from, (to) => setTarget(to));
  emit('panel');
}

/** Takes a vertex picked outside the canvas, such as a search hit. */
export function takeTarget(key) {
  if (mode?.kind !== 'edge' || mode.to) return false;
  stopConnect();
  setTarget(key);
  return true;
}

function setTarget(to) {
  mode.to = to;
  const [a, b] = [element(mode.from), element(to)];
  if (!a || !b) { cancel(); return; }
  // Guess the label from edges that already run between these two kinds of vertex.
  const like = new Map([...state.edges].filter(([, e]) => state.vertices.get(e.from)?.label === a.label && state.vertices.get(e.to)?.label === b.label));
  mode.label = countLabels(like)[0]?.[0] ?? '';
  mode.rows = suggest('edge', mode.label);
  emit('panel');
  $('#right [name=label]')?.focus();
}

function drawNewEdge() {
  if (!element(mode.from) || (mode.to && !element(mode.to))) { mode = null; emit('panel'); return; }
  if (!mode.to) {
    pane().replaceChildren(h('h2', {}, 'New edge'), endsOf(mode.from),
      h('p', {}, 'Pick the vertex to connect to, here or with search.'), h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel')));
    return;
  }
  mode.list = rowList(mode.rows, { kind: 'edge', label: () => mode.label, changed: () => {} });
  pane().replaceChildren(h('h2', {}, 'New edge'),
    endsOf(mode.from, mode.to),
    h('button', { class: 'link', onclick: () => { [mode.from, mode.to] = [mode.to, mode.from]; emit('panel'); } }, 'Swap direction'),
    labelInput('edge', countLabels(state.edges)), h('h3', {}, 'Properties'), mode.list, idInput(),
    h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel'), h('button', { class: 'primary', onclick: () => create('edge') }, 'Create')));
}
