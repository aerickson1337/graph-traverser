// What the canvas says about itself: how much is showing, or why nothing is.
import { setPref, state } from '../model/state.ts';
import { canGoBack, goBack, showOnly } from '../model/scope.ts';
import { $, h, plural } from '../lib/dom.ts';

export function note(count: number, unconnected: number) {
  const el = $('#canvas-note');
  const parts: (Node | string)[] = [];
  if (state.visible) {
    parts.push(`Showing ${count.toLocaleString('en')} of ${plural(state.vertices.size, 'loaded vertex', 'loaded vertices')}. `,
      ...(canGoBack() ? [h('button', { class: 'link', title: 'Show what was shown before', onclick: goBack }, 'Back'), ' '] : []),
      h('button', { class: 'link', onclick: () => showOnly(null) }, 'Show all'));
  } else if (canGoBack()) {
    parts.push(h('button', { class: 'link', title: 'Show what was shown before', onclick: goBack }, 'Back'));
  } else if (state.partial) {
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
  el.replaceChildren(h('h2', {}, 'The graph is empty'),
    h('p', {}, state.info.readOnly ? 'Vertices will appear here once something writes them.' : 'Double-click anywhere to add a vertex, or import a file.'));
}
