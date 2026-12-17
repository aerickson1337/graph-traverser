// A bar between two parts of the page, to drag or to move with the arrow keys.
import { h } from './dom.js';

/** move gets the pointer's height on the page, nudge gets -1 or 1, and done is called when it was let go. */
export function splitter({ id, label, move, nudge, done }) {
  let held = false;
  const release = () => { if (held) done(); held = false; };
  return h('div', { id, class: 'split', role: 'separator', tabIndex: 0, title: 'Drag to resize', 'aria-label': label, 'aria-orientation': 'horizontal',
    onpointerdown: (ev) => { held = true; ev.currentTarget.setPointerCapture(ev.pointerId); ev.preventDefault(); },
    onpointermove: (ev) => { if (held) move(ev.clientY); },
    onpointerup: release,
    onpointercancel: release,
    onkeydown: (ev) => {
      const way = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
      if (way) { ev.preventDefault(); nudge(way); done(); }
    } });
}
