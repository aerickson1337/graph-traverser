// The strip that shows when something changed: added and changed stand on the
// line, removed hangs below it, and stripes mark when nobody was looking.
import { state } from '../model/state.ts';
import { bins } from '../model/history.ts';
import { $, clock, h } from '../lib/dom.ts';
import type { Batch, What } from '../model/types.ts';
import type { Bin } from '../model/history.ts';

const UP = 24; // pixels above the line
const DOWN = 10; // and below it
const WIDE = 10; // pixels for each column

const tall = (n: number, most: number) => (n ? Math.min(most, 4 + 4 * Math.log2(n + 1)) : 0);

const why = () => (state.error ? 'no connection' : 'not watching');

/** What part of the history to show: the last minutes, or since the page was opened. */
export function span(minutes: number) {
  const now = Date.now();
  const { start } = state.history;
  return { from: minutes ? now - minutes * 60_000 : Math.min(start ?? now, now - 1000), to: now };
}

const counts = (b: Bin) => (['added', 'changed', 'removed'] as What[]).filter((k) => b[k]).map((k) => `${b[k].toLocaleString('en')} ${k}`).join(', ');

/** A mark on the strip, which knows the newest batch in it. */
export type Tick = HTMLSpanElement & { batch?: Batch };

export function drawTimeline(minutes: number, chosen: Batch | undefined) {
  const box = $('#timeline');
  const { from, to } = span(minutes);
  const at = (t: number) => (100 * (Math.max(from, t) - from)) / (to - from);
  const columns = Math.max(20, Math.floor(box.clientWidth / WIDE));
  const bar = (what: What, height: number, bottom: number) => height > 0 && h('i', { class: what, style: `height:${height}px;bottom:${bottom}px` });
  const ticks = bins(state.history.batches, from, to, columns).map((b) => {
    const up = tall(b.added + b.changed, UP);
    const added = b.changed ? (up * b.added) / (b.added + b.changed) : up;
    const tick = h('span', { class: `tick${chosen && bins([chosen], from, to, columns)[0]?.i === b.i ? ' on' : ''}`, style: `left:${(100 * b.i) / columns}%;width:${100 / columns}%`, title: `${clock(b.batch.at)}  ${counts(b)}` },
      bar('changed', up - added, DOWN + 1), bar('added', added, DOWN + 1 + up - added), bar('removed', tall(b.removed, DOWN), DOWN - tall(b.removed, DOWN)));
    return Object.assign(tick, { batch: b.batch }) as Tick;
  });
  const gaps = state.history.gapsUntil(Date.now(), why()).filter((g) => g.to > from).map((g) => h('span', { class: 'gap', style: `left:${at(g.from)}%;width:${at(g.to) - at(g.from)}%`,
    title: `${clock(g.from)} to ${clock(g.to)}: ${g.why}. Changes from then show up at the end of it.` }, h('span', {}, g.why)));
  const { start } = state.history;
  box.replaceChildren(h('span', { class: 'line' }), ...gaps,
    start !== null && start > from ? h('span', { class: 'start', style: `left:${at(start)}%`, title: `The history starts at ${clock(start)}, when this page was opened or the history was cleared` }) : '', ...ticks);
  $('#timeline-scale').replaceChildren(...[0, 1, 2, 3, 4].map((i) => h('span', {}, i === 4 ? 'now' : clock(from + ((to - from) * i) / 4, to - from > 240_000))));
}
