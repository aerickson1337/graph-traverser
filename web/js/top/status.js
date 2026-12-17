// The connection in the corner, and the banner when there is none.
import { state } from '../model/state.js';
import { $, h } from '../lib/dom.js';

export function status() {
  const ok = !state.error;
  $('#conn').className = `conn ${ok ? 'ok' : 'down'}`;
  $('#conn').replaceChildren(h('span', { class: 'dot' }), h('span', { class: 'url', title: state.info.url }, state.info.source !== 'g' && `${state.info.source} · `,
      state.info.url.replace(/^wss?:\/\//, '').replace(/\/gremlin$/, '') || 'connecting'),
    state.info.readOnly ? h('span', { class: 'tag' }, 'read-only') : '');
  const b = $('#banner');
  b.hidden = ok;
  if (!ok) {
    b.textContent = state.error.status === 0 ? state.error.message
      : `Cannot read the graph at ${state.info.url || 'the Gremlin server'}. Trying again every few seconds. ${state.loaded ? 'What you see may be out of date. ' : ''}(${state.error.message.slice(0, 200)})`;
  }
  $('#import').hidden = state.info.readOnly;
}
