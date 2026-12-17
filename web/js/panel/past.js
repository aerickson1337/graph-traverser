// What the history knows about one element, also when it is gone.
import { emit, isVertex, state } from '../model/state.js';
import { styleOf } from '../model/look.js';
import { describe } from '../model/diff.js';
import { clock, copy, h, swatch } from '../lib/dom.js';
import { show } from '../lib/value.js';
import { copyJSON, endsOf, pane } from './parts.js';
import { rowList, toRow } from './properties.js';

const MOST = 20;

export const SIGNS = { added: '+', changed: '~', removed: '−' };

const about = (key) => state.history.entries((c) => c.key === key);

export const timesChanged = (key) => about(key).length;

export function past(key) {
  const all = about(key);
  if (!all.length) return '';
  return h('div', {}, h('h3', {}, 'History', all.length > MOST && h('span', { class: 'n' }, `latest ${MOST} of ${all.length}`)),
    h('ul', { class: 'past' }, all.slice(0, MOST).map(({ batch, change }) => h('li', { class: change.what },
      h('time', {}, clock(batch.at)), h('span', { class: 'sign' }, SIGNS[change.what]), h('span', { class: 'does' }, describe(change), batch.you && h('span', { class: 'quiet' }, ' (you)'))))));
}

/** The panel for an element that was removed, as it was when it was last seen. */
export function drawGone({ batch, change }) {
  const el = change.before;
  const vertex = isVertex(el.key);
  pane().replaceChildren(
    h('div', { class: 'title' }, vertex && swatch(styleOf(el.label)), h('div', {}, h('h2', {}, change.name), h('div', { class: 'quiet' }, vertex ? 'vertex' : 'edge'))),
    h('p', { class: 'error' }, `Removed ${batch.since ? `between ${clock(batch.since)} and` : 'at'} ${clock(batch.at)}${batch.you ? ', by you' : ''}. This is how it was last seen.`),
    h('div', { class: 'id' }, h('span', { class: 'quiet' }, `id (${el.id.t})`), h('code', {}, show(el.id)),
      h('button', { class: 'link', onclick: () => copy(show(el.id), 'Id copied') }, 'Copy'),
      h('span', { class: 'quiet' }, 'label'), h('span', { class: 'of' }, el.label)),
    vertex ? '' : endsOf(el.from, el.to),
    h('div', { class: 'row' },
      vertex && !state.info.readOnly && h('button', { title: 'Opens a form with these properties. Its edges do not come back.', onclick: () => emit('new-vertex', { copy: el }) }, 'Create it again…'),
      h('button', { onclick: () => copyJSON([el]) }, 'Copy as JSON')),
    h('h3', {}, 'Properties'),
    rowList(el.props.map(toRow), { kind: vertex ? 'vertex' : 'edge', label: () => el.label, changed: () => {}, locked: true }),
    past(el.key));
}
