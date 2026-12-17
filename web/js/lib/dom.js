// Small DOM helpers. Text from the graph only ever goes in as text nodes.
export const $ = (sel) => document.querySelector(sel);

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export function toast(text, kind = 'info') {
  const el = h('div', { class: `toast ${kind}` }, h('span', {}, text),
    h('button', { 'aria-label': 'Dismiss', onclick: () => el.remove() }, '×'));
  $('#toasts').append(el);
  if (kind !== 'error') setTimeout(() => el.remove(), 4000);
  else setTimeout(() => el.remove(), 15000);
}

/** Copies text. Browsers offer navigator.clipboard only on https and localhost, not on a LAN address. */
export async function copy(text, done) {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else copyOldWay(text);
    toast(done);
  } catch { toast('The browser did not allow copying', 'error'); }
}

function copyOldWay(text) {
  const focused = document.activeElement;
  const box = h('textarea', { class: 'offscreen', readOnly: true, 'aria-hidden': 'true' });
  box.value = text;
  document.body.append(box);
  box.select();
  const copied = document.execCommand('copy');
  box.remove();
  focused?.focus();
  if (!copied) throw new Error('refused');
}

/** A time of day. short leaves out the seconds. */
export const clock = (t, short = false) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(short ? {} : { second: '2-digit' }) });

/** Has the browser download something. */
export function saveFile(name, content) {
  const url = URL.createObjectURL(new Blob([content]));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Shows a modal and resolves with the value given to close(), or null when dismissed. */
export function dialog(build) {
  const el = $('#dialog');
  return new Promise((resolve) => {
    let result = null;
    const close = (v) => { result = v; el.close(); };
    el.replaceChildren(...[build(close)].flat());
    el.onclose = () => { el.replaceChildren(); resolve(result); };
    el.showModal();
  });
}

export const confirm = (title, text, action) => dialog((close) => [
  h('h2', {}, title),
  h('p', {}, text),
  h('div', { class: 'buttons' },
    h('button', { onclick: () => close(null), autofocus: true }, 'Cancel'),
    h('button', { class: 'danger', onclick: () => close(true) }, action)),
]);

export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

const PATHS = {
  ellipse: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z',
  'round-rectangle': 'M4 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z',
  diamond: 'M8 .8 15.2 8 8 15.2.8 8z',
  hexagon: 'M4.3 1.8h7.4L15.4 8l-3.7 6.2H4.3L.6 8z',
  triangle: 'M8 1.5 15 14.5H1z',
};

export function swatch(style) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'swatch');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[style.shape]);
  p.setAttribute('fill', style.color);
  svg.append(p);
  return svg;
}
