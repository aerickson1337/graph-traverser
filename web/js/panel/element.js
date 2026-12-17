// The panel for one vertex or edge.
import { element, emit, isVertex, state } from '../model/state.js';
import { putEdge, putVertex, refresh } from '../model/sync.js';
import { hide, select } from '../model/scope.js';
import { nameOf, styleOf } from '../model/look.js';
import { edgesOf } from '../model/catalog.js';
import { post } from '../lib/api.js';
import { $, confirm, copy, h, swatch, toast } from '../lib/dom.js';
import { show } from '../lib/value.js';
import { focus, widen } from '../graph/reach.js';
import { differing } from '../model/diff.js';
import { copyJSON, elementLink, endsOf, nowText, pane } from './parts.js';
import { past } from './past.js';
import { readRows, rowList, toRow } from './properties.js';
import { remove } from './remove.js';

export function drawElement(el) {
  const vertex = isVertex(el.key);
  const kind = vertex ? 'vertex' : 'edge';
  const locked = state.info.readOnly;
  const draft = state.drafts.get(el.key);
  const rows = draft?.rows ?? el.props.map(toRow);
  const footer = h('div', { class: 'footer' });
  const drift = h('div', { id: 'drift' });
  const drawFooter = () => {
    const d = state.drafts.get(el.key);
    footer.replaceChildren(...(d ? [
      h('button', { onclick: () => { state.drafts.delete(el.key); emit('panel'); } }, 'Discard'),
      h('button', { class: 'primary', onclick: () => saveElement(el.key) }, 'Save')] : []));
    footer.hidden = !d;
  };
  const changed = () => {
    if (!state.drafts.has(el.key)) state.drafts.set(el.key, { base: el.props, rows, name: nameOf(el.key) });
    drawFooter();
  };
  pane().replaceChildren(
    h('div', { class: 'title' }, vertex && swatch(styleOf(el.label)), h('div', {}, h('h2', {}, vertex ? nameOf(el.key) : el.label), h('div', { class: 'quiet' }, kind))),
    h('div', { class: 'id' }, h('span', { class: 'quiet' }, `id (${el.id.t})`), h('code', {}, show(el.id)),
      h('button', { class: 'link', onclick: () => copy(show(el.id), 'Id copied') }, 'Copy'),
      h('span', { class: 'quiet' }, 'label'), h('span', { class: 'of' }, el.label)),
    vertex ? '' : endsOf(el.from, el.to),
    actions(el, vertex),
    drift,
    h('h3', {}, 'Properties'),
    rowList(rows, { kind, label: () => el.label, changed, locked }),
    footer,
    vertex ? edgeList(el.key) : '',
    past(el.key));
  drawFooter();
  if (draft) drawDrift(el, draft);
}

// Hide, Expand and Connect act on the canvas, so they are only there next to it.
function actions(el, vertex) {
  const onGraph = vertex && state.view === 'graph';
  const edit = !state.info.readOnly;
  return h('div', { class: 'row' },
    h('button', { title: vertex ? 'Show only this vertex and its neighbors' : 'Show only this edge and its ends', onclick: () => focus(el.key) }, state.view === 'graph' ? 'Focus' : 'View in graph'),
    onGraph && (state.partial || state.visible) && h('button', { onclick: () => widen(el.key) }, 'Expand'),
    onGraph && h('button', { onclick: () => hide([el.key]) }, 'Hide'),
    onGraph && edit && h('button', { onclick: () => emit('connect', el.key), title: 'Add an edge from here (c)' }, 'Connect'),
    vertex && edit && h('button', { onclick: () => emit('new-vertex', { copy: el }) }, 'Duplicate'),
    h('button', { onclick: () => copyJSON([el]) }, 'Copy as JSON'),
    edit && h('button', { class: 'danger', onclick: () => remove([el.key]) }, 'Delete'));
}

function edgeList(key) {
  const groups = new Map();
  for (const e of edgesOf(key)) {
    for (const dir of [e.from === key && 'out', e.to === key && 'in'].filter(Boolean)) {
      const name = dir === 'out' ? `${e.label} →` : `← ${e.label}`;
      groups.set(name, [...(groups.get(name) ?? []), [e, dir === 'out' ? e.to : e.from]]);
    }
  }
  return h('div', {}, h('h3', {}, 'Edges'), groups.size ? [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([name, list]) => h('details', { open: list.length <= 12 },
    h('summary', {}, h('span', {}, name), h('span', { class: 'quiet' }, String(list.length))),
    h('ul', { class: 'plain' }, list.slice(0, 200).map(([e, other]) => h('li', {}, elementLink(other),
      h('button', { class: 'link quiet', onclick: () => select([e.key], { reveal: true }) }, 'edge')))))) : h('p', { class: 'quiet' }, 'No edges.'));
}

// The element changed in the graph while a form with unsaved edits is open.
export function drawDrift(el, draft) {
  const box = $('#drift');
  if (!box) return;
  const keys = differing(draft.base, el.props);
  box.replaceChildren(...(keys.length ? [h('div', { class: 'notice' },
    h('p', {}, `Changed in the graph while you were editing: ${nowText(keys, el.props)}.`),
    h('p', { class: 'quiet' }, 'Saving writes only the properties you edited.'))] : []));
}

async function saveElement(key, force = false) {
  const draft = state.drafts.get(key);
  const el = element(key);
  if (!draft || !el) return;
  const want = readRows(draft.rows);
  if (!want) { drawElement(el); return; }
  const kind = isVertex(key) ? 'vertex' : 'edge';
  if (kind === 'edge' && new Set(want.map((p) => p.key)).size !== want.length) { toast('An edge can hold only one value per property name.', 'error'); return; }
  try {
    const saved = await post('update', { kind, id: el.id, base: draft.base, want, force });
    state.drafts.delete(key);
    (kind === 'vertex' ? putVertex : putEdge)(saved);
    emit('panel');
    toast('Saved');
  } catch (e) {
    if (e.status === 409) {
      const question = `Since you started editing, ${nowText(e.body.keys, e.body.current.props)}. Overwrite that with your edit?`;
      if (await confirm('Someone else changed this', question, 'Overwrite')) await saveElement(key, true);
    } else if (e.status === 404) {
      toast('It was deleted from the graph in the meantime, so there is nothing to save to.', 'error');
      refresh();
    } else toast(e.message, 'error');
  }
}
