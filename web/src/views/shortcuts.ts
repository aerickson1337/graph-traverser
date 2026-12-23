// The parts of the left pane that lead to something: saved searches, and what looks wrong.
import { state } from '../model/state.ts';
import { mixedTypes } from '../model/catalog.ts';
import { findLoaded, forget, searches, showFound } from '../model/find.ts';
import { parse } from '../model/query.ts';
import { select } from '../model/scope.ts';
import { during, h, oops, toast } from '../lib/dom.ts';

const MOST = 10;

async function open(text: string) {
  try { if (!await during('Loading what matches…', showFound(text))) toast(`Nothing matches “${text}” now.`); } catch (e) { oops(e); }
}

export function savedSearches() {
  if (!searches.length) return [];
  const part = state.partial || state.edgesCut;
  return [h('h3', {}, 'Saved searches'), h('ul', { class: 'labels' }, searches.map((text) => h('li', { class: 'saved' },
    h('button', { class: 'link name', title: 'Show what matches on the graph', onclick: () => open(text) }, text),
    h('span', { class: 'n', title: part ? 'Matches in the part that is loaded' : 'Matches' }, `${findLoaded(parse(text)).length.toLocaleString('en')}${part ? '+' : ''}`),
    h('button', { class: 'icon', title: 'Forget this search', 'aria-label': `Forget ${text}`, onclick: () => forget(text) }, '×'))))];
}

/** Properties that are stored with more than one type, which often is a mistake of the application. */
export function checks() {
  const mixed = mixedTypes();
  if (!mixed.length) return [];
  return [h('h3', {}, 'Mixed types'), h('ul', { class: 'plain' }, mixed.slice(0, MOST).map(({ label, key, types }) => h('li', {},
    h('button', { class: 'link mixed', title: 'Select the ones with the less common type', onclick: () => select(types.slice(1).flatMap((t) => t.elements), { reveal: true }) },
      h('span', { class: 'warn' }, `⚠ ${label}.${key}`), ` ${types.map((t) => `${t.type} on ${t.elements.length.toLocaleString('en')}`).join(', ')}`)))),
  mixed.length > MOST ? h('p', { class: 'quiet' }, `and ${mixed.length - MOST} more, in the Schema tab`) : ''];
}
