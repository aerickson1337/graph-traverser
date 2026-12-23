// What the canvas says about itself: how much is showing, or why nothing is.
import { inView, setPref, state } from '../model/state.ts';
import { showOnly } from '../model/scope.ts';
import { openNamed } from '../model/open.ts';
import { inWords } from '../model/build.ts';
import { $, h, plural } from '../lib/dom.ts';

export function note(count: number, unconnected: number) {
  const el = $('#canvas-note');
  const parts: (Node | string)[] = [];
  if (state.partial && !inView() && !state.visible) {
    parts.push(`This graph is larger than the limit of ${state.info.limit.toLocaleString('en')}, so only part of it is loaded. Search looks at all of it.`);
  }
  if (unconnected) {
    parts.push(` ${plural(unconnected, 'unconnected vertex', 'unconnected vertices')} hidden. `,
      h('button', { class: 'link', onclick: () => setPref('hideUnconnected', false) }, 'Show'));
  }
  if (state.edgesCut) parts.push(' The graph has too many edges to load them all.');
  el.replaceChildren(...parts);
  el.hidden = parts.length === 0;
  emptyNote(count);
}

function emptyNote(count: number) {
  const el = $('#canvas-empty');
  el.hidden = !state.loaded || count > 0;
  if (el.hidden) return;
  if (state.vertices.size) {
    el.replaceChildren(h('p', {}, 'Everything is hidden.'),
      h('button', { onclick: () => { state.hidden.clear(); setPref('hideUnconnected', false); showOnly(null); } }, 'Show all'));
    return;
  }
  if (inView()) {
    const { view, range } = state.open;
    const whole = state.info.views.find((v) => v.whole);
    el.replaceChildren(h('h2', {}, range ? `Nothing in ${view} in the last ${inWords(range)}` : `Nothing in ${view}`),
      ...(whole ? [h('button', { onclick: () => openNamed(whole.name, false) }, 'Open the whole graph')] : []));
    return;
  }
  el.replaceChildren(h('h2', {}, 'The graph is empty'),
    h('p', {}, state.info.readOnly ? 'Vertices will appear here once something writes them.'
      : state.info.import ? 'Double-click anywhere to add a vertex, or import a file.' : 'Double-click anywhere to add a vertex.'));
}
