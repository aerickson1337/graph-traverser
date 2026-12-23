// The Views tab: every view there is to open, and the builder for one's own.
import { mine, on, openView, setView, state } from '../model/state.ts';
import { inWords } from '../model/build.ts';
import { forgetView, openNamed } from '../model/open.ts';
import { $, confirm, copy, h, type Child } from '../lib/dom.ts';
import { build, builder, changed } from './builder.ts';
import type { View } from '../api.gen.ts';

/** Which one the page is about. No name: a new one. */
interface Chosen { own: boolean; name?: string }

let chosen: Chosen | null = null; // null until someone looks

const list = h('aside', { class: 'view-list', 'aria-label': 'All views' });
const page = h('div', { class: 'view-page' });
const form = builder((name) => { chosen = { own: true, name }; setView('graph'); });

const canMake = () => state.info.console !== 'off';
const find = ({ own, name }: Chosen) => (own ? mine() : state.info.views).find((v) => v.name === name);
const isOpen = (v: View) => openView() === v;

/** Asks before what was changed in the builder is lost. */
const leave = async () => !changed() || confirm('Leave without saving?', 'What you changed in this view is not saved.', 'Leave');

async function open(own: boolean, v: View) {
  setView('graph'); // which says that it is on its way
  if (!isOpen(v)) await openNamed(v.name, own);
}

const asText = (v: View) => copy(JSON.stringify(v, null, 2), 'Copied, for the server’s file of views');

async function forget(v: View) {
  if (!await confirm(`Delete ${v.name}?`, 'It is saved in this browser only. Nothing in the graph changes.', 'Delete')) return;
  await forgetView(v.name);
  chosen = null;
  draw();
}

async function choose(next: Chosen, from?: View, query?: string) {
  if (!await leave()) return;
  chosen = next;
  const v = from ?? find(next);
  const built = next.own && build(v, next.name, query);
  draw(); // the form says what it still reads
  if (await built !== false) draw();
}

/** Turns to the tab with a new view, that starts from this query if there is one. */
export async function newView(query = '') {
  setView('views');
  await choose({ own: true }, undefined, query);
}

/** Turns to the tab with this view of one's own. */
export async function editView(v: View) {
  setView('views');
  await choose({ own: true, name: v.name });
}

const another = (v: View) => choose({ own: true }, { ...v, name: `${v.name} copy`.slice(0, 60) });

function drawList() {
  const one = (own: boolean) => (v: View) => h('li', {}, h('button', { class: 'label', 'aria-current': chosen?.own === own && chosen.name === v.name && 'true', title: v.about, onclick: () => choose({ own, name: v.name }) },
    h('span', { class: 'name' }, v.name), isOpen(v) && h('span', { class: 'quiet' }, 'open')));
  const group = (title: string, own: boolean, views: View[], none: string) => [h('h3', {}, title), views.length ? h('ul', { class: 'plain' }, views.map(one(own))) : h('p', { class: 'quiet' }, none)];
  list.replaceChildren(...h('div', {},
    canMake() && h('button', { class: 'primary', 'aria-current': chosen?.own && chosen.name === undefined && 'true', onclick: () => choose({ own: true }) }, 'New view'),
    group('For everyone', false, state.info.views, ''),
    canMake() && group('Saved in this browser', true, mine(), 'None yet.')).childNodes);
}

const head = (title: string, ...buttons: Child[]) => h('header', {}, h('h2', {}, title), h('div', { class: 'tools' }, ...buttons));

/** A view that the server offers: what it is, which only its operator can change. */
function offered(v: View) {
  return [
    head(v.name, h('button', { class: 'primary', onclick: () => open(false, v) }, 'Open'), !v.whole && canMake() && h('button', { title: 'Make a view of your own that starts as this one', onclick: () => another(v) }, 'Make a copy'),
      h('button', { onclick: () => asText(v) }, 'Copy as JSON')),
    v.about && h('p', {}, v.about),
    v.whole ? h('p', { class: 'quiet' }, `The whole graph, up to ${state.info.limit.toLocaleString('en')} vertices.`)
      : h('dl', {}, h('dt', {}, 'Start from'), h('dd', {}, (v.start ?? []).map((s) => h('code', {}, s))), h('dt', {}, 'Edges'), h('dd', {}, v.edges ? h('code', {}, v.edges) : 'none'),
        v.time && [h('dt', {}, 'Time'), h('dd', {}, h('code', {}, v.time)), h('dt', {}, 'How far back'), h('dd', {}, (v.ranges ?? []).map(inWords).join(', '))]),
    h('p', { class: 'quiet' }, 'Everyone who uses this viewer has this view. It is set where the viewer is started.'),
  ];
}

function ofMine(v?: View) {
  return [
    head(v ? v.name : 'New view', v && [h('button', { onclick: () => open(true, v) }, 'Open'), h('button', { onclick: () => another(v) }, 'Make a copy'),
      h('button', { title: 'For the file of views that the server offers to everyone', onclick: () => asText(v) }, 'Copy as JSON'), h('button', { class: 'danger-text', onclick: () => forget(v) }, 'Delete')]),
    form,
  ];
}

function draw() {
  if (state.view !== 'views' || !chosen) return;
  drawList();
  const v = find(chosen);
  if (chosen.name !== undefined && !v) { chosen = null; void turnTo(); return; } // it was deleted, here or in another tab
  page.replaceChildren(...h('div', {}, chosen.own ? ofMine(v) : v && offered(v)).childNodes);
}

/** Shows what was looked at last, or what is open, or a new view if that is the whole graph. */
async function turnTo() {
  if (chosen) { draw(); return; }
  const v = openView();
  if (v && (!v.whole || !canMake())) await choose({ own: Boolean(state.open.mine), name: v.name });
  else await choose({ own: true });
}

export function start() {
  $('#view-views').append(list, page);
  on('view', () => { if (state.view === 'views') void turnTo(); });
  on('open', draw);
  on(['open', 'status'], () => {
    const some = canMake() || state.info.views.some((v) => !v.whole);
    $('#tabs [data-view=views]').hidden = !some;
    if (!some && state.view === 'views') setView('graph');
  });
}
