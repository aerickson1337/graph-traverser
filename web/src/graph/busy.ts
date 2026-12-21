// Says that something is going on.
import { state } from '../model/state.ts';
import { $ } from '../lib/dom.ts';
import { LARGE } from './layout.ts';

let fading: ReturnType<typeof setTimeout> | undefined;

/** Shows the spinner with a text, or with null takes it away. done is said for a moment after. */
export function busy(text: string | null, done = '') {
  clearTimeout(fading);
  const el = $('#busy');
  if (text || done) $('#busy-text').textContent = text || done;
  el.classList.remove('aside');
  el.classList.toggle('done', !text);
  el.hidden = !text && !done;
  if (!text && done) fading = setTimeout(() => { el.hidden = true; }, 1800);
  $('#canvas').classList.toggle('waiting', Boolean(text));
  $<HTMLButtonElement>('#relayout').disabled = Boolean(text);
}

/** Says at the bottom that something goes on, while the canvas stays usable. busy() ends it. */
export function aside(text: string) {
  busy(null);
  $('#busy-text').textContent = text;
  $('#busy').classList.replace('done', 'aside');
  $('#busy').hidden = false;
}

export const large = () => state.vertices.size + state.edges.size > LARGE;

// Time for the browser to show the spinner, before work that holds up the page.
export const painted = () => new Promise((r) => { setTimeout(r, 100); requestAnimationFrame(() => setTimeout(r, 0)); });
