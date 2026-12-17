// Says that something is going on.
import { state } from '../model/state.js';
import { $ } from '../lib/dom.js';

/** Shows the spinner with a text, or with null takes it away. */
export function busy(text, done = '') {
  clearTimeout(busy.t);
  const el = $('#busy');
  if (text || done) $('#busy-text').textContent = text || done;
  el.classList.toggle('done', !text);
  el.hidden = !text && !done;
  if (!text && done) busy.t = setTimeout(() => { el.hidden = true; }, 1800);
  $('#canvas').classList.toggle('waiting', Boolean(text));
  $('#relayout').disabled = Boolean(text);
}

export const large = () => state.vertices.size + state.edges.size > 1500;

// Time for the browser to show the spinner, before work that holds up the page.
export const painted = () => new Promise((r) => { setTimeout(r, 100); requestAnimationFrame(() => setTimeout(r, 0)); });
