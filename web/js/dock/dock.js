// The panels at the bottom: the history, which folds to a strip, and the console next to it.
import { emit, on, save, saved, state } from '../model/state.js';
import { $ } from '../lib/dom.js';
import { splitter } from '../lib/splitter.js';
import { buildConsole, focusConsole } from './console.js';
import { startHistory } from './history.js';

const LOW = 170;

// A large window starts with everything open. On a small one the graph needs the room.
const roomy = innerWidth >= 1500 && innerHeight >= 900;
const dock = { open: roomy, console: true, height: 310, ...saved('dock', {}) };

let lent = false; // whether the dock was only opened for the console

const set = (change) => { Object.assign(dock, change); save('dock', dock); draw(); };

const tallest = () => Math.max(LOW, Math.round($('main').clientHeight * 0.65));

function resize(to) {
  dock.height = Math.max(LOW, Math.min(tallest(), to));
  $('#dock').style.height = dock.open ? `min(${dock.height}px, 60vh)` : '';
}

const consoleShown = () => dock.open && dock.console && !state.info.readOnly;

function draw() {
  $('#dock').classList.toggle('open', dock.open);
  $('#dock-split').hidden = !dock.open;
  $('#history-list').hidden = !dock.open;
  $('#history-tools').hidden = !dock.open;
  $('#history-toggle').setAttribute('aria-expanded', String(dock.open));
  $('#console-toggle').hidden = state.info.readOnly; // a script can change anything
  $('#console-toggle').setAttribute('aria-expanded', String(consoleShown()));
  $('#console').hidden = !consoleShown();
  if (consoleShown()) buildConsole();
  resize(dock.height);
  emit('dock');
}

function toggleDock() { lent = false; set({ open: !dock.open }); }

export function toggleConsole() {
  if (state.info.readOnly) return;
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
  let locked = state.info.readOnly;
  on((what) => { if (what === 'status' && locked !== state.info.readOnly) { locked = state.info.readOnly; draw(); } });
  draw();
}
