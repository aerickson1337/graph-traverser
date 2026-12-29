// The panel for one vertex or edge.
import { element, emit, isEdge, isVertex, state } from '../model/state.ts';
import { own, putEdge, putVertex, refresh } from '../model/sync.ts';
import { hide, select } from '../model/scope.ts';
import { nameOf, styleOf } from '../model/look.ts';
import { edgesOf } from '../model/catalog.ts';
import { ApiError, post } from '../lib/api.ts';
import { confirm, copy, during, h, maybe, oops, swatch, toast } from '../lib/dom.ts';
import { show } from '../lib/value.ts';
import { linkTo } from '../top/links.ts';
import { focus, widen } from '../graph/reach.ts';
import { differing } from '../model/diff.ts';
import { closer, copyJSON, elementLink, endsOf, nowText, pane } from './parts.ts';
import { past } from './past.ts';
import { ONE_VALUE, readRows, repeats, rowList, toRow } from './properties.ts';
import { remove } from './remove.ts';
import type * as api from '../api.gen.ts';
import type { Draft, Edge, Element, Key, VKey } from '../model/types.ts';

export function drawElement(el: Element) {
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
  pane().replaceChildren(closer(),
    h('div', { class: 'title' }, vertex && swatch(styleOf(el.label)), h('div', {}, h('h2', {}, vertex ? nameOf(el.key) : el.label), h('div', { class: 'quiet' }, kind))),
    h('div', { class: 'id' }, h('span', { class: 'quiet' }, `id (${el.id.t})`), h('code', {}, show(el.id)),
      h('button', { class: 'link', onclick: () => copy(show(el.id), 'Id copied') }, 'Copy'),
      h('span', { class: 'quiet' }, 'label'), h('span', { class: 'of' }, el.label)),
    isEdge(el) ? endsOf(el.from, el.to) : '',
    actions(el),
    drift,
    h('h3', {}, 'Properties'),
    rowList(rows, { kind, label: () => el.label, changed, locked }),
    footer,
    isVertex(el.key) ? edgeList(el.key) : '',
    past(el.key));
  drawFooter();
  if (draft) drawDrift(el, draft);
}

// Hide, Expand and Connect act on the canvas, so they are only there next to it.
function actions(el: Element) {
  const v = isVertex(el.key) ? el.key : null;
  const onGraph = state.view === 'graph' ? v : null;
  const edit = !state.info.readOnly;
  return h('div', { class: 'row actions' },
    h('button', { title: v ? 'Show only this vertex and its neighbors' : 'Show only this edge and its ends', onclick: () => focus(el.key) }, state.view === 'graph' ? 'Focus' : 'View in graph'),
    onGraph && (state.partial || state.visible) && h('button', { onclick: () => widen(onGraph) }, 'Expand'),
    onGraph && h('button', { onclick: () => hide([onGraph]) }, 'Hide'),
    onGraph && edit && h('button', { onclick: () => emit('connect', onGraph), title: 'Add an edge from here (c)' }, 'Connect'),
    v && edit && h('button', { onclick: () => emit('new-vertex', { copy: el }) }, 'Duplicate'),
    h('button', { onclick: () => copyJSON([el]) }, 'Copy as JSON'),
    h('button', { title: 'Copy the address that opens this in the viewer', onclick: () => copy(linkTo(el), v ? `Copied a link to the vertex ${nameOf(v)}` : `Copied a link to this edge, ${el.label}`) }, 'Copy link'),
    edit && h('button', { class: 'danger', onclick: () => remove([el.key]) }, 'Delete'));
}

function edgeList(key: VKey) {
  const groups = new Map<string, [Edge, VKey][]>();
  for (const e of edgesOf(key)) {
    for (const dir of [e.from === key && 'out', e.to === key && 'in'] as const) {
      if (!dir) continue;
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
export function drawDrift(el: Element, draft: Draft) {
  const box = maybe('#drift');
  if (!box) return;
  const keys = differing(draft.base, el.props);
  box.replaceChildren(...(keys.length ? [h('div', { class: 'notice' },
    h('p', {}, `Changed in the graph while you were editing: ${nowText(keys, el.props)}.`),
    h('p', { class: 'quiet' }, 'Saving writes only the properties you edited.'))] : []));
}

async function saveElement(key: Key, force = false) {
  const draft = state.drafts.get(key);
  const el = element(key);
  if (!draft || !el) return;
  const want = readRows(draft.rows);
  if (!want) { drawElement(el); return; }
  const kind = isVertex(key) ? 'vertex' : 'edge';
  if (kind === 'edge' && repeats(want)) { toast(ONE_VALUE, 'error'); return; }
  try {
    await during('Saving…', own(async () => {
      const saved = await post('update', { kind, id: el.id, base: draft.base, want, force });
      state.drafts.delete(key);
      if (kind === 'vertex') putVertex(saved); else putEdge(saved as api.Edge);
    }));
    emit('panel');
    toast('Saved');
  } catch (e) {
    const conflict = e instanceof ApiError ? e.conflict : undefined;
    if (conflict) {
      const question = `Since you started editing, ${nowText(conflict.keys, conflict.current.props)}. Overwrite that with your edit?`;
      if (await confirm('Someone else changed this', question, 'Overwrite')) await saveElement(key, true);
    } else if (e instanceof ApiError && e.status === 404) {
      toast('It was deleted from the graph in the meantime, so there is nothing to save to.', 'error');
      void refresh();
    } else oops(e);
  }
}

