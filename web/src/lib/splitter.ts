// A bar between two parts of the page, to drag or to move with the arrow keys.
import { h } from './dom.ts';

interface Options {
  id: string;
  label: string;
  /** Gets the pointer's place on the page: its height, or how far across. */
  move: (at: number) => void;
  /** Gets -1 (up or left) or 1. */
  nudge: (way: -1 | 1) => void;
  /** Called when it was let go. */
  done: () => void;
  /** Whether it stands upright between two panes, rather than across the page. */
  upright?: boolean;
}

export function splitter({ id, label, move, nudge, done, upright = false }: Options) {
  let held = false;
  const release = () => { if (held) done(); held = false; };
  const keys: Record<string, -1 | 1> = upright ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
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
