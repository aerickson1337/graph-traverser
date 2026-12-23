// The forms for a new vertex and a new edge.
import { element, emit, isVertex, setView, state } from '../model/state.ts';
import { own, putEdge, putVertex } from '../model/sync.ts';
import { select } from '../model/scope.ts';
import { countLabels, keysFor } from '../model/catalog.ts';
import { post } from '../lib/api.ts';
import { during, h, maybe, oops, toast } from '../lib/dom.ts';
import { isWritable } from '../lib/value.ts';
import { fromText } from '../lib/parse.ts';
import { startConnect, stopConnect } from '../graph/connect.ts';
import { endsOf, pane } from './parts.ts';
import { ONE_VALUE, readRows, repeats, rowList, suggest, toRow, type RowList } from './properties.ts';
import type * as api from '../api.gen.ts';
import type { Element, Kind, Point, Row, VKey } from '../model/types.ts';

interface Form {
  label: string;
  id: string; // the id to give it, as typed, or '' to let the graph choose
  idType: string;
  rows: Row[];
  list?: RowList;
}

type Making =
  | (Form & { kind: 'vertex'; at: Point | undefined })
  | (Form & { kind: 'edge'; from: VKey; to: VKey | null });

let mode: Making | null = null; // while something is being made

export const creating = () => mode !== null;

export const drawForm = () => {
  if (mode?.kind === 'vertex') drawNewVertex(mode);
  else if (mode?.kind === 'edge') drawNewEdge(mode);
};

const focusLabel = () => maybe<HTMLInputElement>('#right [name=label]')?.focus();

/** Leaves the form without a word, because something else was selected. */
export function leave() {
  mode = null;
  stopConnect();
}

export function newVertex({ at, copy, label: asked }: { at?: Point; copy?: Element; label?: string } = {}) {
  if (state.info.readOnly) return;
  stopConnect();
  const label = copy?.label ?? asked ?? countLabels(state.vertices)[0]?.[0] ?? '';
  mode = { kind: 'vertex', at, label, id: '', idType: 'string', rows: copy ? copyRows(copy) : suggest('vertex', label) };
  if (state.selection.length) { state.selection = []; emit('selection'); } else emit('panel');
  focusLabel();
}

/** The properties of an element as new ones, but for those of a type that cannot be written. */
function copyRows(el: Element): Row[] {
  const left = el.props.filter((p) => !isWritable(p.value.t)).map((p) => p.key);
  if (left.length) toast(`Not copied, because the viewer can only show values of this type: ${left.join(', ')}.`, 'error');
  return el.props.filter((p) => isWritable(p.value.t)).map((p) => ({ ...toRow(p), id: undefined, isNew: true }));
}

function labelInput(m: Making, list: [string, number][]) {
  return h('label', { class: 'field' }, 'Label',
    h('input', { name: 'label', value: m.label, placeholder: m.kind === 'edge' ? 'such as knows' : 'such as person',
      onkeydown: (ev) => { if (ev.key === 'Enter') void create(m); }, list: 'known-labels', spellcheck: 'false', autocomplete: 'off', oninput: (ev) => {
        m.label = ev.currentTarget.value;
        // Offer the properties other elements with this label have, unless some are filled in.
        if (m.rows.every((r) => r.untouched) && keysFor(m.kind, m.label).length) { m.rows.splice(0, m.rows.length, ...suggest(m.kind, m.label)); m.list?.redraw(); }
      } }),
    h('datalist', { id: 'known-labels' }, list.map(([l]) => h('option', { value: l }))));
}

const idInput = (m: Making) => h('details', {}, h('summary', {}, 'Choose the id yourself'),
  h('div', { class: 'row' }, h('input', { 'aria-label': 'Id', value: m.id, oninput: (ev) => { m.id = ev.currentTarget.value; } }),
    h('select', { 'aria-label': 'Id type', onchange: (ev) => { m.idType = ev.currentTarget.value; } }, ['string', 'long', 'int', 'uuid'].map((t) => h('option', { selected: t === m.idType }, t)))),
  h('p', { class: 'quiet' }, 'The graph picks one if this is empty.'));

export function cancel() {
  leave();
  emit('panel');
}

const list = (m: Making, kind: Kind) => (m.list = rowList(m.rows, { kind, label: () => m.label, changed: () => {} }));

function drawNewVertex(m: Making & { kind: 'vertex' }) {
  pane().replaceChildren(h('h2', {}, 'New vertex'), labelInput(m, countLabels(state.vertices)), h('h3', {}, 'Properties'), list(m, 'vertex'), idInput(m),
    h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel'), h('button', { class: 'primary', onclick: () => create(m) }, 'Create')));
}

async function create(m: Making) {
  const props = readRows(m.rows);
  if (!props) { m.list?.redraw(); return; }
  if (m.kind === 'edge' && repeats(props)) { toast(ONE_VALUE, 'error'); return; }
  if (!m.label.trim()) { toast('Give it a label first.', 'error'); focusLabel(); return; }
  try {
    const id = m.id.trim() ? fromText(m.idType, m.id.trim()) : undefined;
    const body: api.NewElement = { ...(id && { id }), label: m.label, props };
    let key;
    if (m.kind === 'vertex') key = await during('Creating…', own(async () => putVertex(await post('vertex', body), m.at)));
    else {
      const [from, to] = [element(m.from), m.to && element(m.to)];
      if (!from || !to) { toast('One of its ends was deleted from the graph in the meantime.', 'error'); return; }
      key = await during('Creating…', own(async () => putEdge(await post('edge', { ...body, out: from.id, in: to.id }))));
    }
    mode = null;
    select([key], { reveal: m.kind === 'edge' || !m.at });
  } catch (e) { oops(e); }
}

export function connect(from: VKey) {
  if (state.info.readOnly || !isVertex(from)) return;
  setView('graph');
  mode = { kind: 'edge', from, to: null, label: '', id: '', idType: 'string', rows: [] };
  const m = mode;
  startConnect(from, (to) => setTarget(m, to));
  emit('panel');
}

/** Takes a vertex picked outside the canvas, such as a search hit. */
export function takeTarget(key: VKey) {
  if (mode?.kind !== 'edge' || mode.to) return false;
  stopConnect();
  setTarget(mode, key);
  return true;
}

function setTarget(m: Making & { kind: 'edge' }, to: VKey) {
  m.to = to;
  const [a, b] = [element(m.from), element(to)];
  if (!a || !b) { cancel(); return; }
  // Guess the label from edges that already run between these two kinds of vertex.
  const like = new Map([...state.edges].filter(([, e]) => state.vertices.get(e.from)?.label === a.label && state.vertices.get(e.to)?.label === b.label));
  m.label = countLabels(like)[0]?.[0] ?? '';
  m.rows = suggest('edge', m.label);
  emit('panel');
  focusLabel();
}

function drawNewEdge(m: Making & { kind: 'edge' }) {
  if (!element(m.from) || (m.to && !element(m.to))) { mode = null; emit('panel'); return; }
  if (!m.to) {
    pane().replaceChildren(h('h2', {}, 'New edge'), endsOf(m.from),
      h('p', {}, 'Pick the vertex to connect to, here or with search.'), h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel')));
    return;
  }
  const to = m.to;
  pane().replaceChildren(h('h2', {}, 'New edge'),
    endsOf(m.from, to),
    h('button', { class: 'link', onclick: () => { [m.from, m.to] = [to, m.from]; emit('panel'); } }, 'Swap direction'),
    labelInput(m, countLabels(state.edges)), h('h3', {}, 'Properties'), list(m, 'edge'), idInput(m),
    h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel'), h('button', { class: 'primary', onclick: () => create(m) }, 'Create')));
}
