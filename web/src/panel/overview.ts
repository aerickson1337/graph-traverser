// The panel when nothing, or more than one thing, is selected.
import { element, emit, isVertex, setView, state } from '../model/state.ts';
import { hide, select, showOnly } from '../model/scope.ts';
import { nameOf } from '../model/look.ts';
import { h } from '../lib/dom.ts';
import { closer, copyJSON, countText, elementLink, pane } from './parts.ts';
import { remove } from './remove.ts';
import type { Key } from '../model/types.ts';

/** For who may edit. To anyone else the pane is not there while nothing is selected. */
export function drawNothing() {
  pane().replaceChildren(
    h('button', { class: 'primary wide', onclick: () => emit('new-vertex') }, 'New vertex'),
    draftList(),
    h('div', { class: 'help' },
      h('p', {}, 'Select a vertex or edge to see its properties.'),
      h('dl', {},
        h('dt', {}, 'Double-click a vertex'), h('dd', {}, 'Show only it and its neighbors'),
        h('dt', {}, 'Double-click the canvas'), h('dd', {}, 'Add a vertex there'),
        h('dt', {}, 'Drag the circle next to a selected vertex'), h('dd', {}, 'Draw an edge to another vertex. Clicking the circle and then the other vertex works too.'),
        h('dt', {}, 'Shift and drag'), h('dd', {}, 'Select several'),
        h('dt', {}, h('kbd', {}, 'e')), h('dd', {}, 'Add the neighbors of the selected vertex'),
        h('dt', {}, h('kbd', {}, 'b')), h('dd', {}, 'Show what was shown before'),
        h('dt', {}, h('kbd', {}, 's')), h('dd', {}, 'Undo what you narrowed, hid or added'),
        h('dt', {}, h('kbd', {}, 'n')), h('dd', {}, 'New vertex'), h('dt', {}, h('kbd', {}, 'c')), h('dd', {}, 'Connect the selected vertex to the one you click next'),
        h('dt', {}, h('kbd', {}, 'Delete')), h('dd', {}, 'Delete the selection'),
        h('dt', {}, h('kbd', {}, '/')), h('dd', {}, 'Search. ', h('code', {}, 'status:packed'), ' looks in one property. ', h('code', {}, 'age:>30'), ' and ', h('code', {}, 'age:<30'), ' compare, ', h('code', {}, 'name:=Ada'), ' is the exact value, and ', h('code', {}, 'email:'), ' is any value.'),
        state.info.console !== 'off' && [h('dt', {}, h('kbd', {}, '`')), h('dd', {}, 'Gremlin console')])));
}

function draftList() {
  if (!state.drafts.size) return '';
  return h('div', { class: 'notice' }, h('strong', {}, 'Unsaved edits'),
    [...state.drafts.keys()].map((k) => h('button', { class: 'link', onclick: () => select([k], { reveal: true }) }, nameOf(k))));
}

export function drawMany(sel: Key[]) {
  const vertices = sel.filter(isVertex);
  pane().replaceChildren(closer(), h('h2', {}, countText(vertices.length, sel.length - vertices.length)),
    h('div', { class: 'row actions' },
      h('button', { disabled: !vertices.length, onclick: () => { setView('graph'); showOnly(vertices); } }, state.view === 'graph' ? 'Show only these' : 'View in graph'),
      state.view === 'graph' && h('button', { disabled: !vertices.length, onclick: () => hide(vertices) }, 'Hide'),
      h('button', { onclick: () => copyJSON(sel.flatMap((k) => element(k) ?? [])) }, 'Copy as JSON'),
      !state.info.readOnly && h('button', { class: 'danger', onclick: () => remove(sel) }, 'Delete')),
    h('ul', { class: 'plain' }, sel.slice(0, 100).map((k) => h('li', {}, elementLink(k)))));
}
