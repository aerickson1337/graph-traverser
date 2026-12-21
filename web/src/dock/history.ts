// The history panel: the strip, the latest or chosen change, and the list.
import { element, emit, isVertex, on, save, saved, state } from '../model/state.ts';
import { select } from '../model/scope.ts';
import { styleOf } from '../model/look.ts';
import { describe } from '../model/diff.ts';
import { $, clock, h, maybe, saveFile, swatch } from '../lib/dom.ts';
import { SIGNS } from '../panel/past.ts';
import { drawTimeline, span, type Tick } from './timeline.ts';
import type { Batch, Element, Entry, What } from '../model/types.ts';

const MOST = 300; // rows in the list
const RANGES: [number, string][] = [[10, '10 min'], [60, '1 hour'], [0, 'All']];

let range = saved('historyRange', 10);
let mine = false; // whether to list only what happened to the selected elements
let chosen: Entry | null = null;
let choosing = false;

const same = (a: Entry | null, b: Entry | null) => a !== null && b !== null && a.change === b.change;

const listed = () => state.history.entries(mine ? (c) => state.selection.includes(c.key) : undefined);

/** Goes to the element of a change, or shows how it was if it is gone. */
function choose(entry: Entry) {
  chosen = entry;
  choosing = true;
  const { key } = entry.change;
  if (element(key)) select([key], { reveal: true });
  else {
    select([]);
    const last = state.history.entries((c) => c.key === key)[0]; // its removal, if that was seen
    if (last?.change.before) emit('gone', last);
  }
  choosing = false;
  draw();
  maybe('#history-list .on')?.scrollIntoView({ block: 'nearest' });
}

function step(by: number) {
  const all = listed();
  const i = all.findIndex((e) => same(e, chosen));
  const next = all[Math.max(0, Math.min(all.length - 1, i < 0 ? 0 : i + by))];
  if (next) choose(next);
}

const when = (b: Batch) => (b.since ? `by ${clock(b.at)}` : clock(b.at));

const whenTitle = (b: Batch) => (b.since ? `Some time between ${clock(b.since)} and ${clock(b.at)}. Nobody was looking then.` : new Date(b.at).toLocaleString());

const line = ({ batch, change }: Entry) => [
  h('time', { title: whenTitle(batch) }, when(batch)), h('span', { class: 'sign' }, SIGNS[change.what]),
  h('span', { class: 'who' }, isVertex(change.key) ? swatch(styleOf(change.label)) : h('span', { class: 'wire' }), h('span', {}, change.name ?? '')),
  h('span', { class: 'does', title: describe(change) }, describe(change)),
  batch.you && h('span', { class: 'tag', title: 'Changed here, in this page' }, 'you')];

function drawNow(all: Entry[]) {
  const entry = chosen ?? all[0];
  $('#history-now').replaceChildren(...(entry ? [h('span', { class: `entry ${entry.change.what}` }, line(entry))]
    : [h('span', { class: 'quiet' }, 'Nothing has changed since this page was opened.')]));
  const { from, to } = span(range);
  const n: Record<What, number> = { added: 0, changed: 0, removed: 0 };
  for (const b of state.history.batches) if (b.at >= from && b.at <= to) for (const c of b.changes) n[c.what]++;
  $('#history-counts').replaceChildren(...(Object.entries(n) as [What, number][]).map(([what, count]) => h('span', { class: what, title: what }, h('span', { class: 'sign' }, SIGNS[what]), ` ${count.toLocaleString('en')}`)));
}

function drawList(all: Entry[]) {
  const list = $('#history-list');
  if (list.hidden) return;
  const top = list.scrollTop;
  const more = state.history.batches.reduce((n, b) => n + b.more, 0) + Math.max(0, all.length - MOST);
  list.replaceChildren(...all.slice(0, MOST).map((e) => h('button', { class: `entry ${e.change.what}${same(e, chosen) ? ' on' : ''}`, onclick: () => choose(e) }, line(e))),
    more ? h('p', { class: 'quiet' }, `and ${more.toLocaleString('en')} more`) : '',
    all.length ? '' : h('p', { class: 'quiet' }, mine ? 'Nothing has changed on what is selected.' : 'Changes to the graph are listed here as they are seen, with the old and the new value.'));
  list.scrollTop = top;
}

function draw() {
  const all = listed();
  drawNow(all);
  drawList(all);
  drawTimeline(range, chosen?.batch);
}

/** The local time, as in the names of the server's files: 20261231-235959. */
function stamp(d: Date) {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

function download() {
  const { start, batches } = state.history;
  const iso = (t: number | null | undefined) => (t ? new Date(t).toISOString() : t);
  const bare = (el: Element | undefined) => el && { id: el.id, label: el.label, ...('out' in el && { out: el.out, in: el.in }), props: el.props };
  saveFile(`history-${stamp(new Date())}.json`, JSON.stringify({
    from: iso(start), to: iso(Date.now()),
    notWatched: state.history.gapsUntil(Date.now(), 'not watching').map((g) => ({ from: iso(g.from), to: iso(g.to), why: g.why })),
    changes: batches.toReversed().flatMap((b) => b.changes.map((c) => ({ seen: iso(b.at), notBefore: iso(b.since), byYou: b.you, what: c.what, kind: isVertex(c.key) ? 'vertex' : 'edge', name: c.name, before: bare(c.before), after: bare(c.after) }))),
  }, null, 2));
}

function clear() {
  state.history.clear(Date.now());
  chosen = null;
  emit('history');
  emit('panel');
}

export function startHistory(toggle: () => void) {
  $('#history').append(
    h('div', { class: 'dock-head' },
      h('button', { id: 'history-toggle', class: 'fold', 'aria-controls': 'history-list', onclick: toggle }, h('span', { class: 'arrow', 'aria-hidden': 'true' }), 'History'),
      h('div', { id: 'history-now' }), h('div', { id: 'history-counts' }),
      h('div', { class: 'tools' },
        h('button', { title: 'Older change', 'aria-label': 'Older change', onclick: () => step(1) }, '‹'),
        h('button', { title: 'Newer change', 'aria-label': 'Newer change', onclick: () => step(-1) }, '›'),
        h('select', { 'aria-label': 'How far back', onchange: (ev) => { range = Number(ev.currentTarget.value); save('historyRange', range); draw(); } },
          RANGES.map(([v, text]) => h('option', { value: String(v), selected: v === range }, text))))),
    h('div', { id: 'timeline', 'aria-hidden': 'true' }), h('div', { id: 'timeline-scale', 'aria-hidden': 'true' }),
    h('div', { id: 'history-tools' },
      h('label', { class: 'check-line' }, h('input', { type: 'checkbox', onchange: (ev) => { mine = ev.currentTarget.checked; draw(); } }), 'Only what is selected'),
      h('button', { class: 'link', title: 'Download the history as JSON, with the whole elements before and after', onclick: download }, 'Save as file'),
      h('button', { class: 'link', onclick: clear }, 'Clear')),
    h('div', { id: 'history-list', hidden: true }));
  // The strip is drawn again every few seconds, which would lose a click that takes two events.
  $('#timeline').addEventListener('pointerdown', (ev) => {
    const { batch } = ((ev.target as HTMLElement).closest('.tick') ?? {}) as Tick;
    const change = batch?.changes[0];
    if (batch && change) choose({ batch, change });
  });
  new ResizeObserver(() => drawTimeline(range, chosen?.batch)).observe($('#timeline'));
  on('selection', () => { if (!choosing) { chosen = null; draw(); } });
  on(['history', 'theme', 'dock'], draw);
  on('status', () => { drawNow(listed()); drawTimeline(range, chosen?.batch); }); // time goes on
  draw();
}
