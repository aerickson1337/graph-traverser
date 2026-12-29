// Which parts of the page there are: those that this viewer has, and that this user has a use for.
import { setView, shows, state } from '../model/state.ts';
import { $ } from '../lib/dom.ts';
import type { View } from '../model/types.ts';

/** The tabs there are. Without a console nobody can make a view, and the bar above the canvas opens those there are. */
const tabs = (): Record<View, boolean> => ({ graph: true, table: shows('table'), schema: shows('schema'), views: state.info.console !== 'off' });

export function parts() {
  const { readOnly } = state.info;
  document.documentElement.classList.toggle('reader', readOnly);
  const all = Object.entries(tabs()) as [View, boolean][];
  for (const [view, there] of all) {
    $(`#tabs [data-view=${view}]`).hidden = !there;
    $(`#tab-pick [value=${view}]`).hidden = !there; // some browsers list a hidden option, so it cannot be chosen either
    $<HTMLOptionElement>(`#tab-pick [value=${view}]`).disabled = !there;
  }
  const single = all.filter(([, there]) => there).length < 2;
  $('#tabs').hidden = $('#tab-pick').hidden = single;
  if (!tabs()[state.view]) setView('graph');
  $('#import').hidden = !state.info.import;
  $('#export').hidden = !shows('export');
  $('#history-open').hidden = !shows('history');
  // While the page looks by itself, someone who changes nothing has nothing to look for.
  $('#refresh').hidden = readOnly && $<HTMLInputElement>('#auto').checked;
}
