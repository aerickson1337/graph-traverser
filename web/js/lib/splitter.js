// A bar between two parts of the page, to drag or to move with the arrow keys.
import { h } from './dom.js';

/**
 * A bar across the page, or one that stands upright between two panes (upright: true).
 * move gets the pointer's place on the page (its height, or how far across), nudge gets
 * -1 (up or left) or 1, and done is called when it was let go.
 */
export function splitter({ id, label, move, nudge, done, upright = false }) {
  let held = false;
  const release = () => { if (held) done(); held = false; };
  const keys = upright ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
  return h('div', { id, class: upright ? 'split upright' : 'split', role: 'separator', tabIndex: 0, title: 'Drag to resize', 'aria-label': label,
    'aria-orientation': upright ? 'vertical' : 'horizontal',
    onpointerdown: (ev) => { held = true; ev.currentTarget.setPointerCapture(ev.pointerId); ev.preventDefault(); },
    onpointermove: (ev) => { if (held) move(upright ? ev.clientX : ev.clientY); },
    onpointerup: release,
    onpointercancel: release,
    onkeydown: (ev) => {
      const way = keys[ev.key];
      if (way) { ev.preventDefault(); nudge(way); done(); }
    } });
}
