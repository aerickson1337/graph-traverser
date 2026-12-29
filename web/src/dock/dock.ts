// The panels at the bottom: the history, which folds to a strip, and the console next to it.
import { emit, on, save, saved, shows, state } from '../model/state.ts';
import { $ } from '../lib/dom.ts';
import { splitter } from '../lib/splitter.ts';
import { buildConsole, focusConsole } from './console.ts';
import { startHistory } from './history.ts';

const LOW = 170;

// A large window starts with everything open. On a small one the graph needs the room.
const roomy = innerWidth >= 1500 && innerHeight >= 900;
const dock = { open: roomy, console: true, height: 310, ...saved('dock', {}) };

let lent = false; // whether the dock was only opened for the console

const set = (change: Partial<typeof dock>) => { Object.assign(dock, change); save('dock', dock); draw(); };

const tallest = () => Math.max(LOW, Math.round($('main').clientHeight * 0.65));

function resize(to: number) {
  dock.height = Math.max(LOW, Math.min(tallest(), to));
  $('#dock').style.height = isOpen() ? `min(${dock.height}px, 60vh)` : '';
}

const noConsole = () => state.info.console === 'off';

const consoleShown = () => dock.open && dock.console && !noConsole();

/** Whether there is something open. Without the history, that is only the console. */
const isOpen = () => dock.open && (shows('history') || consoleShown());

function draw() {
  $('#dock').classList.toggle('open', isOpen());
  $('#dock').hidden = !isOpen() && !shows('history');
  $('#history').hidden = !shows('history');
  $('#dock-split').hidden = !dock.open;
  $('#history-list').hidden = !dock.open;
  $('#history-tools').hidden = !dock.open;
  $('#history-toggle').setAttribute('aria-expanded', String(dock.open));
  $('#console-toggle').hidden = noConsole();
  $('#console-toggle').setAttribute('aria-expanded', String(consoleShown()));
  $('#console').hidden = !consoleShown();
  if (consoleShown()) buildConsole();
  resize(dock.height);
  emit('dock');
}

export function toggleDock() { lent = false; set({ open: !dock.open }); }

export function toggleConsole() {
  if (noConsole()) return;
  if (consoleShown()) {
    set({ console: false, open: dock.open && !lent });
    lent = false;
    return;
  }
  lent = !dock.open;
  set({ open: true, console: true });
  focusConsole();
}

export function startDock() {
  $('#dock').prepend(splitter({ id: 'dock-split', label: 'Height of the bottom panels', done: () => save('dock', dock), nudge: (way) => resize(dock.height - 20 * way),
    move: (y) => resize($('#dock').getBoundingClientRect().bottom - y) }));
  startHistory(toggleDock);
  $('#console-toggle').onclick = toggleConsole;
  const there = () => `${noConsole()} ${shows('history')}`;
  let was = there();
  on('status', () => { if (was !== there()) { was = there(); draw(); } });
  draw();
}
