// The name and the connection in the corner, and the banner when there is none.
import { introduced, shows, state } from '../model/state.ts';
import { ApiError } from '../lib/api.ts';
import { $, h } from '../lib/dom.ts';

export function status() {
  const { error, info } = state;
  $('#conn').className = `conn ${error ? 'down' : 'ok'}`;
  $('#conn').replaceChildren(h('span', { class: 'dot' }), h('span', { class: 'url', title: info.url }, info.source !== 'g' && `${info.source} · `,
    info.url.replace(/^wss?:\/\//, '').replace(/\/gremlin$/, '') || 'connecting'),
  info.readOnly ? h('span', { class: 'tag' }, 'read-only') : '');
  const address = !introduced() || shows('address');
  $('#conn').hidden = !address; // the banner says when there is no connection
  $('#brand').hidden = address && !$('#brand').matches('.own'); // the name of the viewer takes the place of the address
  const b = $('#banner');
  b.hidden = !error;
  if (error) {
    b.textContent = error instanceof ApiError && error.status === 0 ? error.message
      : `Cannot read the graph at ${info.url || 'the Gremlin server'}. Trying again every few seconds. ${state.loaded ? 'What you see may be out of date. ' : ''}(${error.message.slice(0, 200)})`;
  }
}
