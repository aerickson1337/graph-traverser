// The bar above the canvas: which view is open and how far back it looks.
import { canvasOnly, inView, mine, on, openView, state } from '../model/state.ts';
import { changedByHand, openNamed, openRange } from '../model/open.ts';
import { wait } from '../views/controls.ts';
import { editView, newView } from '../views/manage.ts';
import { inBrief, inWords } from '../model/build.ts';
import { $, h, plural, type Child } from '../lib/dom.ts';
import type { View } from '../api.gen.ts';

function drawChoice() {
  const { info, open } = state;
  const choices = (views: View[], own: boolean) => views.map((v) => h('option', { value: v.name, title: v.about, 'data-mine': own, selected: v.name === open.view && own === Boolean(open.mine) }, v.name));
  $('#open-view').replaceChildren(...choices(info.views, false),
    ...(mine().length ? [h('optgroup', { label: 'Saved in this browser' }, choices(mine(), true))] : []),
    ...(info.console === 'off' ? [] : [h('option', { 'data-new': true }, 'New view…')]));
  const ranges = openView()?.ranges ?? [];
  $('#ranges').hidden = !ranges.length;
  $('#ranges').replaceChildren(...ranges.map((r) => h('button', { 'aria-pressed': String(open.range === r), title: `The last ${inWords(r)}`, 'aria-label': inWords(r), onclick: () => openRange(r) }, h('span', { class: 'long' }, inWords(r)), h('span', { class: 'brief' }, inBrief(r)))));
  $('#about-view').hidden = !openView() || (!inView() && !openView()?.about);
}

const day = (iso: string) => new Date(iso).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** How much the view gives. */
function sum(): Child {
  const cut = inView() && state.more && h('span', { class: 'cut', title: `The view has more than the limit of ${state.info.limit.toLocaleString('en')} vertices` },
    state.since ? `Full: goes back to ${day(state.since)} only` : 'Full: there is more');
  return [cut, h('span', {}, plural(state.vertices.size - state.extra.size, 'vertex', 'vertices'))];
}

/** What the view is made of, for who wants to know. */
function explain(v: View): Child {
  const { range } = state.open;
  if (v.whole) return h('p', {}, v.about ?? '');
  return [
    v.about && h('p', {}, v.about),
    h('dl', {}, h('dt', {}, 'Start from'), h('dd', {}, (v.start ?? []).map((s) => h('code', {}, s))),
      v.time && range && [h('dt', {}, 'When'), h('dd', {}, h('code', {}, v.time), ` in the last ${inWords(range)}, newest first`)],
      h('dt', {}, 'Edges'), h('dd', {}, v.edges ? h('code', {}, v.edges) : 'none')),
    state.open.mine && h('div', { class: 'buttons' }, h('button', { onclick: () => editView(v) }, 'Edit')),
  ];
}

function draw() {
  const { views } = state.info;
  $('#viewbar').hidden = canvasOnly || (state.view !== 'graph' && state.view !== 'table') || (views.every((v) => v.whole) && views.length < 2 && !mine().length); // there is nothing to choose
  const v = openView();
  $('#view-sum').replaceChildren(...h('div', {}, state.opening ? state.view === 'table' && wait('Opening…') : state.loaded && sum()).childNodes);
  $('#view-about').hidden = !v || $('#about-view').getAttribute('aria-expanded') !== 'true';
  if (v) $('#view-about').replaceChildren(...h('div', {}, explain(v)).childNodes);
  $<HTMLButtonElement>('#show-all').disabled = !changedByHand();
}

export function startViewbar() {
  $<HTMLSelectElement>('#open-view').onchange = (ev) => {
    const [chosen] = (ev.currentTarget as HTMLSelectElement).selectedOptions;
    if (chosen?.hasAttribute('data-new')) { drawChoice(); void newView(); return; }
    if (chosen) void openNamed(chosen.value, chosen.hasAttribute('data-mine'));
  };
  $('#about-view').onclick = (ev) => {
    const button = ev.currentTarget as HTMLElement;
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
    draw();
  };
  on(['open', 'status'], () => { drawChoice(); draw(); });
  on(['view', 'visible', 'labels'], draw);
  // What it says lies over the canvas, so it goes when one turns to that.
  $('#canvas').addEventListener('pointerdown', () => { if ($('#view-about').hidden) return; $('#about-view').setAttribute('aria-expanded', 'false'); draw(); });
}
