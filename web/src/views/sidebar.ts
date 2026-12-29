// The pane on the left: labels and layout.
import { arrange } from '../graph/arrange.ts';
import { emit, on, save, setPref, state } from '../model/state.ts';
import { captions, styleOf } from '../model/look.ts';
import { countLabels, keysFor } from '../model/catalog.ts';
import { $, h, swatch } from '../lib/dom.ts';
import { checks, savedSearches } from './shortcuts.ts';
import type { Prefs } from '../model/types.ts';

export function start() {
  on(['data', 'labels', 'theme', 'captions', 'searches'], render);
}

function toggle(id: string, visible: boolean) {
  if (visible) state.hidden.delete(id); else state.hidden.add(id);
  emit('visible', { slow: true });
  emit('labels');
}

function labelRow(kind: 'v' | 'e', [label, count]: [string, number]) {
  const id = `${kind}:${label}`;
  const box = h('input', { type: 'checkbox', checked: !state.hidden.has(id), onchange: (ev) => toggle(id, ev.currentTarget.checked) });
  const row = h('label', { class: 'label', title: label }, box, kind === 'v' ? swatch(styleOf(label)) : h('span', { class: 'wire' }), h('span', { class: 'name' }, label), h('span', { class: 'n' }, count.toLocaleString('en')));
  if (kind === 'e') return h('li', {}, row);
  const keys = keysFor('vertex', label).map((k) => k.key);
  const pick = h('select', { 'aria-label': `Caption for ${label}`, title: `What to write under each ${label}`, onchange: (ev) => {
    const to = ev.currentTarget.value;
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- captions is a record kept as JSON
    if (to) captions[label] = to; else delete captions[label];
    save('captions', captions);
    emit('captions');
  } }, h('option', { value: '' }, 'auto'), ['(label)', '(id)', ...keys].map((k) => h('option', { value: k, selected: captions[label] === k }, k)));
  return h('li', {}, row, pick);
}

const prefRow = (name: 'autoArrange' | 'hideUnconnected', text: string, title: string) => h('label', { class: 'label pref', title },
  h('input', { type: 'checkbox', checked: state.prefs[name], onchange: (ev) => setPref(name, ev.currentTarget.checked) }), text);

const ARRANGEMENTS: [Prefs['arrangement'], string][] = [['spread', 'Spread'], ['rings', 'Rings']];
const LABELS: [Prefs['labels'], string][] = [['auto', 'Auto'], ['all', 'All'], ['none', 'On hover']];

function render() {
  const left = $('#left');
  if (left.contains(document.activeElement) && document.activeElement?.tagName === 'SELECT') return;
  const vertices = countLabels(state.vertices);
  const edges = countLabels(state.edges);
  left.replaceChildren(
    h('h3', {}, 'Vertices', h('span', { class: 'n' }, state.vertices.size.toLocaleString('en'))),
    h('ul', { class: 'labels' }, vertices.map((l) => labelRow('v', l))),
    h('h3', {}, 'Edges', h('span', { class: 'n' }, state.edges.size.toLocaleString('en'))),
    h('ul', { class: 'labels' }, edges.map((l) => labelRow('e', l))),
    ...savedSearches(),
    ...checks(),
    h('h3', {}, 'Layout'),
    h('label', { class: 'label pref', title: 'Rings has the selected vertex in the middle, what it is joined to around it, and what those are joined to around them' }, 'Arrange as',
      h('select', { onchange: (ev) => { ev.currentTarget.blur(); setPref('arrangement', ev.currentTarget.value as Prefs['arrangement']); void arrange(); } },
        ARRANGEMENTS.map(([v, text]) => h('option', { value: v, selected: state.prefs.arrangement === v }, text)))),
    prefRow('autoArrange', 'Auto-arrange', 'Arrange again whenever vertices or edges come or go'),
    prefRow('hideUnconnected', 'Hide unconnected', 'Hide vertices that have no visible edge to another vertex'),
    h('label', { class: 'label pref', title: 'Auto writes as many as fit, best connected first. More appear as you zoom in.' }, 'Labels',
      h('select', { onchange: (ev) => { ev.currentTarget.blur(); setPref('labels', ev.currentTarget.value as Prefs['labels']); } },
        LABELS.map(([v, text]) => h('option', { value: v, selected: state.prefs.labels === v }, text)))));
}
