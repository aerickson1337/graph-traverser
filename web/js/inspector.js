import { state, on, element, isVertex, select, nameOf, styleOf, keysFor, countLabels, explore, expand, hide, showOnly,
  putVertex, putEdge, dropElements, refresh, setView, emit } from './store.js';
import { post } from './api.js';
import { $, h, copy as toClipboard, toast, confirm, swatch, plural } from './ui.js';
import { TYPES, fromText, toText, show, same, isCompound, elementJSON } from './value.js';
import { startConnect, stopConnect } from './connect.js';

let mode = null; // null, or {kind: 'vertex'|'edge', rows, label, ...} while creating
let shownSig = '';
const root = () => $('#right');

export function start() {
  on((what, detail) => {
    if (what === 'new-vertex') newVertex(detail);
    if (what === 'connect') connect(detail);
    if (what === 'connect-cancel') cancel();
    if (what === 'selection') { if (state.selection.length) { mode = null; stopConnect(); } render(); }
    if (what === 'data') {
      for (const [key, d] of state.drafts) {
        if (element(key)) continue;
        state.drafts.delete(key);
        toast(`“${d.name}” was deleted from the graph, and your unsaved edits with it.`, 'error');
      }
    }
    if (['data', 'status', 'visible', 'view'].includes(what)) render(false);
  });
  new ResizeObserver(() => root().querySelectorAll('textarea.unmeasured').forEach(grow)).observe(root());
  addEventListener('beforeunload', (ev) => { if (state.drafts.size) ev.preventDefault(); });
  render();
}

/* ---- rows: the editable form of a property ---- */

const toRow = (p) => ({ id: p.id, key: p.key, type: p.value.t, text: toText(p.value), orig: p.value, meta: p.meta });
const blankRow = (key = '', type = 'string') => ({ key, type, text: type === 'bool' ? 'true' : '', isNew: true, untouched: key !== '' });

function readRows(rows) {
  let ok = true;
  const props = [];
  for (const r of rows) {
    r.error = null;
    if (r.untouched) continue; // a suggested property that was left alone
    try {
      if (!r.key.trim()) {
        if (r.isNew && r.text === '') continue;
        throw new Error('Name this property');
      }
      const value = r.orig && r.type === r.orig.t && r.text === toText(r.orig) ? r.orig : fromText(r.type, r.text, r.orig);
      props.push({ id: r.id, key: r.key.trim(), value, meta: r.meta });
    } catch (e) { r.error = e.message; ok = false; }
  }
  return ok ? props : null;
}

function rowEditor(r, { kind, label, changed, removed, locked }) {
  const readOnly = locked || (r.orig && !TYPES.includes(r.orig.t));
  const touch = () => { r.untouched = false; box.classList.remove('untouched'); if (r.error) { r.error = null; box.querySelector('.error')?.remove(); } changed(); };
  const valueBox = h('div', { class: 'value' });
  const box = h('div', { class: `prop${r.untouched ? ' untouched' : ''}` });
  const drawValue = () => {
    const common = { 'aria-label': `Value of ${r.key || 'new property'}`, readOnly, spellcheck: 'false', placeholder: r.untouched ? 'not set' : undefined };
    let input;
    if (r.type === 'bool' && !readOnly) {
      input = h('select', { 'aria-label': common['aria-label'], onchange: (ev) => { r.text = ev.target.value; touch(); } },
        r.untouched && h('option', { value: '' }, 'not set'), h('option', {}, 'true'), h('option', {}, 'false'));
      input.value = r.untouched ? '' : r.text;
    } else if (r.type === 'string' || isCompound(r.type) || readOnly) {
      input = h('textarea', { ...common, rows: 1, oninput: (ev) => { r.text = ev.target.value; grow(ev.target); touch(); } });
      input.value = r.text;
      requestAnimationFrame(() => grow(input));
    } else {
      input = h('input', { ...common, value: r.text, oninput: (ev) => { r.text = ev.target.value; touch(); },
        placeholder: r.type === 'date' ? '2026-01-31T09:30:00Z' : common.placeholder });
    }
    valueBox.replaceChildren(input);
  };
  const type = h('select', { class: 'type', 'aria-label': `Type of ${r.key || 'new property'}`, disabled: readOnly,
    onchange: (ev) => {
      r.type = ev.target.value;
      if (r.type === 'bool' && r.text !== 'false') r.text = 'true';
      drawValue(); touch();
    } }, (TYPES.includes(r.type) ? TYPES : [r.type, ...TYPES]).map((t) => h('option', { selected: t === r.type }, t)));
  const name = r.isNew
    ? h('input', { class: 'key', value: r.key, placeholder: 'name', 'aria-label': 'Property name', list: 'known-keys', spellcheck: 'false',
      oninput: (ev) => {
        r.key = ev.target.value;
        const known = keysFor(kind, label()).find((k) => k.key === r.key);
        if (known && r.text === '' && TYPES.includes(known.type)) { r.type = known.type; type.value = r.type; drawValue(); }
        touch();
      } })
    : h('span', { class: 'key', title: r.key }, r.key);
  drawValue();
  box.append(h('div', { class: 'head' }, name, type,
    !locked && h('button', { class: 'icon', title: 'Remove this property', 'aria-label': `Remove ${r.key || 'property'}`, onclick: removed }, '×')), valueBox);
  if (r.meta?.length) box.append(h('div', { class: 'meta' }, r.meta.map((m) => h('span', {}, `${m.key}: ${show(m.value)}`))));
  if (r.error) box.append(h('div', { class: 'error' }, r.error));
  return box;
}

/** Makes a text box as tall as its text. */
function grow(el) {
  // In a pane that is folded away everything measures zero, so do it once it opens.
  el.classList.toggle('unmeasured', !el.offsetParent);
  if (!el.offsetParent) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
}

function rowList(rows, opts) {
  const list = h('div', { class: 'props' });
  const draw = () => {
    list.replaceChildren(...rows.map((r) => rowEditor(r, { ...opts, removed: () => { rows.splice(rows.indexOf(r), 1); opts.changed(); draw(); } })),
      h('datalist', { id: 'known-keys' }, keysFor(opts.kind, opts.label()).map((k) => h('option', { value: k.key }))));
    if (!rows.length) list.append(h('p', { class: 'quiet' }, 'No properties.'));
    if (!opts.locked) {
      list.append(h('button', { class: 'link', onclick: () => { rows.push(blankRow()); opts.changed(); draw(); list.querySelector('.prop:last-of-type input.key')?.focus(); } }, '+ Add property'));
    }
  };
  draw();
  list.redraw = draw;
  return list;
}

/* ---- the panel ---- */

function render(force = true) {
  if (mode && force) emit('form');
  if (mode) { if (force) (mode.kind === 'vertex' ? drawNewVertex : drawNewEdge)(); return; }
  const sel = state.selection;
  const el = sel.length === 1 ? element(sel[0]) : null;
  const draft = el && state.drafts.get(el.key);
  // Redraw only when something in here changed, so typing and focus survive a refresh.
  const sig = JSON.stringify([sel, el, draft ? 1 : 0, state.drafts.size, state.info.readOnly, state.view, state.partial || state.visible !== null, el && isVertex(el.key) ? edgesOf(el.key).length : 0]);
  if (!force && sig === shownSig) return;
  if (!force && draft) { drawDrift(el, draft); return; }
  shownSig = sig;
  if (el) drawElement(el);
  else if (sel.length) drawMany(sel);
  else drawNothing();
}

function drawNothing() {
  const ro = state.info.readOnly;
  root().replaceChildren(
    ro ? '' : h('button', { class: 'primary wide', onclick: () => newVertex() }, 'New vertex'),
    draftList(),
    h('div', { class: 'help' },
      h('p', {}, 'Select a vertex or edge to see its properties.'),
      h('dl', {},
        h('dt', {}, 'Double-click a vertex'), h('dd', {}, 'Show it with its neighbors, then expand further'),
        !ro && [h('dt', {}, 'Double-click the canvas'), h('dd', {}, 'Add a vertex there')],
        !ro && [h('dt', {}, 'Drag the circle next to a selected vertex'), h('dd', {}, 'Draw an edge to another vertex. Clicking the circle and then the other vertex works too.')],
        h('dt', {}, 'Shift and drag'), h('dd', {}, 'Select several'),
        !ro && [h('dt', {}, h('kbd', {}, 'n')), h('dd', {}, 'New vertex'), h('dt', {}, h('kbd', {}, 'c')), h('dd', {}, 'Connect the selected vertex to the one you click next'),
          h('dt', {}, h('kbd', {}, 'Delete')), h('dd', {}, 'Delete the selection')],
        h('dt', {}, h('kbd', {}, '/')), h('dd', {}, 'Search'),
        h('dt', {}, h('kbd', {}, 'f')), h('dd', {}, 'Fit to screen'))));
}

function draftList() {
  if (!state.drafts.size) return '';
  return h('div', { class: 'notice' }, h('strong', {}, 'Unsaved edits'),
    [...state.drafts.keys()].map((k) => h('button', { class: 'link', onclick: () => select([k], { reveal: true }) }, nameOf(k))));
}

function drawMany(sel) {
  const vertices = sel.filter(isVertex);
  const edges = sel.filter((k) => !isVertex(k));
  root().replaceChildren(h('h2', {}, [vertices.length && plural(vertices.length, 'vertex', 'vertices'), edges.length && plural(edges.length, 'edge')].filter(Boolean).join(' and ')),
    h('div', { class: 'row' },
      h('button', { disabled: !vertices.length, onclick: () => { setView('graph'); showOnly(vertices); } }, state.view === 'graph' ? 'Show only these' : 'View in graph'),
      state.view === 'graph' && h('button', { disabled: !vertices.length, onclick: () => hide(vertices) }, 'Hide'),
      h('button', { onclick: () => copyJSON(sel.map(element)) }, 'Copy as JSON'),
      !state.info.readOnly && h('button', { class: 'danger', onclick: () => remove(sel) }, 'Delete')),
    h('ul', { class: 'plain' }, sel.slice(0, 100).map((k) => h('li', {}, elementLink(k)))));
}

const edgesOf = (key) => [...state.edges.values()].filter((e) => e.from === key || e.to === key);

function elementLink(key) {
  const el = element(key);
  if (!el) return h('span', {}, '(gone)');
  return h('button', { class: 'link el', onclick: () => select([key], { reveal: true }) }, isVertex(key) && swatch(styleOf(el.label)), nameOf(key));
}

function drawElement(el) {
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
      h('button', { onclick: () => { state.drafts.delete(el.key); render(); } }, 'Discard'),
      h('button', { class: 'primary', onclick: () => saveElement(el.key) }, 'Save')] : []));
    footer.hidden = !d;
  };
  const changed = () => {
    if (!state.drafts.has(el.key)) state.drafts.set(el.key, { base: el.props, rows, name: nameOf(el.key) });
    drawFooter();
  };
  root().replaceChildren(
    h('div', { class: 'title' }, vertex && swatch(styleOf(el.label)), h('div', {}, h('h2', {}, vertex ? nameOf(el.key) : el.label), h('div', { class: 'quiet' }, kind))),
    h('div', { class: 'id' }, h('span', { class: 'quiet' }, `id (${el.id.t})`), h('code', {}, show(el.id)),
      h('button', { class: 'link', onclick: () => toClipboard(show(el.id), 'Id copied') }, 'Copy'),
      h('span', { class: 'quiet' }, 'label'), h('span', { class: 'of' }, el.label)),
    vertex ? '' : h('div', { class: 'ends' }, h('span', { class: 'quiet' }, 'from'), elementLink(el.from), h('span', { class: 'quiet' }, 'to'), elementLink(el.to)),
    actions(el, vertex),
    drift,
    h('h3', {}, 'Properties'),
    rowList(rows, { kind, label: () => el.label, changed, locked }),
    footer,
    ...(vertex ? [edgeList(el.key)] : []));
  drawFooter();
  if (draft) drawDrift(el, draft);
}

// Hide, Expand and Connect act on the canvas, so they are only there next to it.
function actions(el, vertex) {
  const onGraph = vertex && state.view === 'graph';
  const edit = !state.info.readOnly;
  return h('div', { class: 'row' },
    viewButton(el.key, vertex ? 'Show only this vertex and its neighbors' : 'Show only this edge and its ends'),
    onGraph && (state.partial || state.visible) && h('button', { onclick: () => grownBy(el.key) }, 'Expand'),
    onGraph && h('button', { onclick: () => hide([el.key]) }, 'Hide'),
    onGraph && edit && h('button', { onclick: () => connect(el.key), title: 'Add an edge from here (c)' }, 'Connect'),
    vertex && edit && h('button', { onclick: () => newVertex({ copy: el }) }, 'Duplicate'),
    h('button', { onclick: () => copyJSON([el]) }, 'Copy as JSON'),
    edit && h('button', { class: 'danger', onclick: () => remove([el.key]) }, 'Delete'));
}

function copyJSON(els) {
  const all = els.map(elementJSON);
  toClipboard(JSON.stringify(all.length === 1 ? all[0] : all, null, 2), all.length === 1 ? 'JSON copied' : `JSON of ${all.length.toLocaleString('en')} elements copied`);
}

const viewButton = (key, title) => h('button', { title, onclick: () => view(key) }, state.view === 'graph' ? 'Focus' : 'View in graph');

export const view = (key) => grownBy(key, explore);

async function grownBy(key, how = expand) {
  try { if (await how(key)) toast('This vertex has a lot of neighbors. Only 200 of them were added.'); } catch (e) { toast(e.message, 'error'); }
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
function drawDrift(el, draft) {
  const box = $('#drift');
  if (!box) return;
  const list = (props, k) => props.filter((p) => p.key === k).map((p) => p.value);
  const keys = [...new Set([...draft.base, ...el.props].map((p) => p.key))].filter((k) => !same(list(draft.base, k), list(el.props, k)));
  box.replaceChildren(...(keys.length ? [h('div', { class: 'notice' },
    h('p', {}, `Changed in the graph while you were editing: ${keys.map((k) => `${k} is now ${list(el.props, k).map(show).join(', ') || 'gone'}`).join('; ')}.`),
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
    render();
    toast('Saved');
  } catch (e) {
    if (e.status === 409) {
      const now = e.body.keys.map((k) => `${k} is now ${e.body.current.props.filter((p) => p.key === k).map((p) => show(p.value)).join(', ') || 'gone'}`).join('; ');
      if (await confirm('Someone else changed this', `Since you started editing, ${now}. Overwrite that with your edit?`, 'Overwrite')) await saveElement(key, true);
    } else if (e.status === 404) {
      toast('It was deleted from the graph in the meantime, so there is nothing to save to.', 'error');
      refresh();
    } else toast(e.message, 'error');
  }
}

/* ---- creating ---- */

export function newVertex({ at, copy } = {}) {
  if (state.info.readOnly) return;
  stopConnect();
  const label = copy?.label ?? countLabels(state.vertices)[0]?.[0] ?? '';
  mode = { kind: 'vertex', at, label, id: '', idType: 'string', rows: copy ? copy.props.map((p) => ({ ...toRow(p), id: undefined, isNew: true })) : suggest('vertex', label) };
  if (state.selection.length) { state.selection = []; emit('selection'); } else render();
  $('#right [name=label]')?.focus();
}

const suggest = (kind, label) => keysFor(kind, label).slice(0, 12).map((k) => blankRow(k.key, TYPES.includes(k.type) ? k.type : 'string'));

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

const cancel = () => { mode = null; stopConnect(); render(); };

function drawNewVertex() {
  mode.list = rowList(mode.rows, { kind: 'vertex', label: () => mode.label, changed: () => {} });
  root().replaceChildren(h('h2', {}, 'New vertex'), labelInput('vertex', countLabels(state.vertices)), h('h3', {}, 'Properties'), mode.list, idInput(),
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
  render();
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
  render();
  $('#right [name=label]')?.focus();
}

function drawNewEdge() {
  if (!element(mode.from) || (mode.to && !element(mode.to))) { mode = null; render(); return; }
  if (!mode.to) {
    root().replaceChildren(h('h2', {}, 'New edge'), h('div', { class: 'ends' }, h('span', { class: 'quiet' }, 'from'), elementLink(mode.from)),
      h('p', {}, 'Pick the vertex to connect to, here or with search.'), h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel')));
    return;
  }
  mode.list = rowList(mode.rows, { kind: 'edge', label: () => mode.label, changed: () => {} });
  root().replaceChildren(h('h2', {}, 'New edge'),
    h('div', { class: 'ends' }, h('span', { class: 'quiet' }, 'from'), elementLink(mode.from), h('span', { class: 'quiet' }, 'to'), elementLink(mode.to)),
    h('button', { class: 'link', onclick: () => { [mode.from, mode.to] = [mode.to, mode.from]; render(); } }, 'Swap direction'),
    labelInput('edge', countLabels(state.edges)), h('h3', {}, 'Properties'), mode.list, idInput(),
    h('div', { class: 'footer' }, h('button', { onclick: cancel }, 'Cancel'), h('button', { class: 'primary', onclick: () => create('edge') }, 'Create')));
}

/** Escape: leave whatever is being made, or clear the selection. */
export function escape() {
  if (mode) cancel(); else if (state.selection.length) select([]);
}

/* ---- deleting ---- */

export async function remove(keys) {
  if (state.info.readOnly || !keys.length) return;
  const vertices = keys.filter(isVertex);
  const edges = keys.filter((k) => !isVertex(k));
  try {
    let extra = '';
    if (vertices.length) {
      const { edges: n } = await post('delete/preview', { vertices: vertices.map((k) => element(k).id) });
      extra = n ? ` ${plural(n, 'edge')} attached to ${vertices.length === 1 ? 'it' : 'them'} will go too.` : '';
    }
    const what = keys.length === 1 ? `“${nameOf(keys[0])}”`
      : [vertices.length && plural(vertices.length, 'vertex', 'vertices'), edges.length && plural(edges.length, 'edge')].filter(Boolean).join(' and ');
    if (!await confirm(`Delete ${what}?`, `This cannot be undone.${extra}`, 'Delete')) return;
    await post('delete', { vertices: vertices.map((k) => element(k)?.id).filter(Boolean), edges: edges.map((k) => element(k)?.id).filter(Boolean) });
    dropElements(keys);
    toast('Deleted');
  } catch (e) { toast(e.message, 'error'); }
}
