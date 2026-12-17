// The pane on the left: labels, layout and what changed.
import { element, emit, isVertex, on, save, setPref, state } from '../model/state.js';
import { select } from '../model/scope.js';
import { captions, styleOf } from '../model/look.js';
import { countLabels, keysFor } from '../model/catalog.js';
import { $, h, swatch } from '../lib/dom.js';

export function start() {
  on((what) => { if (['data', 'labels', 'theme', 'captions'].includes(what)) render(); });
}

function toggle(id, visible) {
  state.hidden[visible ? 'delete' : 'add'](id);
  emit('visible', { slow: true });
  emit('labels');
}

function labelRow(kind, [label, count]) {
  const id = `${kind}:${label}`;
  const box = h('input', { type: 'checkbox', checked: !state.hidden.has(id), onchange: (ev) => toggle(id, ev.target.checked) });
  const row = h('label', { class: 'label', title: label }, box, kind === 'v' ? swatch(styleOf(label)) : h('span', { class: 'wire' }), h('span', { class: 'name' }, label), h('span', { class: 'n' }, count.toLocaleString('en')));
  if (kind === 'e') return h('li', {}, row);
  const keys = keysFor('vertex', label).map((k) => k.key);
  const pick = h('select', { 'aria-label': `Caption for ${label}`, title: `What to write under each ${label}`, onchange: (ev) => {
    if (ev.target.value) captions[label] = ev.target.value; else delete captions[label];
    save('captions', captions);
    emit('captions');
  } }, h('option', { value: '' }, 'auto'), ['(id)', ...keys].map((k) => h('option', { value: k, selected: captions[label] === k }, k)));
  return h('li', {}, row, pick);
}

const prefRow = (name, text, title) => h('label', { class: 'label pref', title },
  h('input', { type: 'checkbox', checked: state.prefs[name], onchange: (ev) => setPref(name, ev.target.checked) }), text);

function render() {
  if ($('#left').contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
  const vertices = countLabels(state.vertices);
  const edges = countLabels(state.edges);
  const time = (d) => d.toLocaleTimeString([], { hour12: false });
  $('#left').replaceChildren(
    h('h3', {}, 'Vertices', h('span', { class: 'n' }, state.vertices.size.toLocaleString('en'))),
    h('ul', { class: 'labels' }, vertices.map((l) => labelRow('v', l))),
    h('h3', {}, 'Edges', h('span', { class: 'n' }, state.edges.size.toLocaleString('en'))),
    h('ul', { class: 'labels' }, edges.map((l) => labelRow('e', l))),
    h('h3', {}, 'Layout'),
    prefRow('autoArrange', 'Auto-arrange', 'Arrange again whenever vertices or edges come or go'),
    prefRow('hideUnconnected', 'Hide unconnected', 'Hide vertices that have no visible edge to another vertex'),
    h('label', { class: 'label pref', title: 'Auto writes as many as fit, best connected first. More appear as you zoom in.' }, 'Labels',
      h('select', { onchange: (ev) => { ev.target.blur(); setPref('labels', ev.target.value); } },
        [['auto', 'Auto'], ['all', 'All'], ['none', 'On hover']].map(([v, text]) => h('option', { value: v, selected: state.prefs.labels === v }, text)))),
    ...(state.activity.length ? [
      h('h3', {}, 'Changes', h('button', { class: 'link', onclick: () => { state.activity = []; render(); } }, 'Clear')),
      h('ul', { class: 'activity' }, state.activity.slice(0, 40).map((a) => h('li', { class: a.what },
        h('span', { class: 'what' }, { added: '+', changed: '~', removed: '−' }[a.what]),
        element(a.key) ? h('button', { class: 'link', title: `${a.what} ${isVertex(a.key) ? a.label : 'edge'}`, onclick: () => select([a.key], { reveal: true }) }, a.name) : h('span', { class: 'gone' }, a.name),
        h('time', {}, time(a.at))))),
    ] : []));
}
