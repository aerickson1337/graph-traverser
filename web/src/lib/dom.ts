// Small DOM helpers. Text from the graph only ever goes in as text nodes.

/** The first element that matches. The page is ours, so a missing one is a bug, found at once. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller knows what it looks for, as with querySelector
export function $<E extends Element = HTMLElement>(sel: string): E {
  const el = document.querySelector<E>(sel);
  if (!el) throw new Error(`nothing on the page matches ${sel}`);
  return el;
}

/** The first element that matches, if there is one. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- as with $
export const maybe = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);

/** An event whose currentTarget is the element the handler is on. */
type On<E, Ev> = Ev & { currentTarget: E };

/** A handler may be async: what it throws is shown, as oops() does. */
type Handlers<E> = { [K in keyof HTMLElementEventMap as `on${K}`]?: (ev: On<E, HTMLElementEventMap[K]>) => unknown };

/** Attributes, and properties such as value or checked. null, undefined and false leave one out. */
export type Attrs<E> = Handlers<E> & { [name: string]: unknown };

export type Child = Node | string | null | undefined | false | Child[];

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs<HTMLElementTagNameMap[K]> | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), handler(v as (ev: Event) => unknown));
    else if (k in el && k !== 'list' && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else if (k === 'value') (el as unknown as { value: string }).value = v as string;
    else el.setAttribute(k, v === true ? '' : typeof v === 'string' ? v : JSON.stringify(v));
  }
  el.append(...nodes(children));
  return el;
}

const handler = (run: (ev: Event) => unknown) => (ev: Event) => {
  const done = run(ev);
  if (done instanceof Promise) done.catch(oops);
};

/** The nodes and text among children, flattened. */
const nodes = (c: Child): (Node | string)[] => (Array.isArray(c) ? c.flatMap(nodes) : c === null || c === undefined || c === false ? [] : [c]);

export function toast(text: string, kind: 'info' | 'error' = 'info') {
  const el: HTMLDivElement = h('div', { class: `toast ${kind}` }, h('span', {}, text),
    h('button', { 'aria-label': 'Dismiss', onclick: () => el.remove() }, '×'));
  $('#toasts').append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 15000 : 4000);
}

/** Says that work goes on, on whichever tab, once it takes longer than a moment. */
export async function during<T>(text: string, work: Promise<T>): Promise<T> {
  const note = h('div', { class: 'toast working', role: 'status' }, h('span', { class: 'spinner small', 'aria-hidden': 'true' }), text);
  const timer = setTimeout(() => { $('#toasts').append(note); }, 300);
  try { return await work; } finally { clearTimeout(timer); note.remove(); }
}

/** The message of something thrown. */
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Thrown by what waited for the server while something newer was done, which counts instead. Nobody needs to hear of it. */
export class Superseded extends Error {}

/** Shows what went wrong. */
export const oops = (e: unknown) => { if (!(e instanceof Superseded)) toast(messageOf(e), 'error'); };

/** Copies text. Browsers offer navigator.clipboard only on https and localhost, not on a LAN address. */
export async function copy(text: string, done: string) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- missing outside a secure context
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else copyOldWay(text);
    toast(done);
  } catch { toast('The browser did not allow copying', 'error'); }
}

function copyOldWay(text: string) {
  const focused = document.activeElement;
  const box = h('textarea', { class: 'offscreen', readOnly: true, 'aria-hidden': 'true' });
  box.value = text;
  document.body.append(box);
  box.select();
  // The old way, for pages that the new one is not offered to.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const copied = document.execCommand('copy');
  box.remove();
  if (focused instanceof HTMLElement) focused.focus();
  if (!copied) throw new Error('refused');
}

/** A time of day. short leaves out the seconds. */
export const clock = (t: number, short = false) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(short ? {} : { second: '2-digit' }) });

/** Has the browser download something. */
export function saveFile(name: string, content: BlobPart) {
  const url = URL.createObjectURL(new Blob([content]));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Shows a modal and resolves with the value given to close(), or null when dismissed. */
export function dialog<T>(build: (close: (v: T | null) => void) => Child): Promise<T | null> {
  const el = $<HTMLDialogElement>('#dialog');
  return new Promise((resolve) => {
    let result: T | null = null;
    const close = (v: T | null) => { result = v; el.close(); };
    el.replaceChildren(...nodes(build(close)));
    el.onclose = () => { el.replaceChildren(); resolve(result); };
    el.showModal();
  });
}

export const confirm = async (title: string, text: string, action: string) => (await dialog<true>((close) => [
  h('h2', {}, title),
  h('p', {}, text),
  h('div', { class: 'buttons' },
    h('button', { onclick: () => close(null), autofocus: true }, 'Cancel'),
    h('button', { class: 'danger', onclick: () => close(true) }, action)),
])) ?? false;

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

const PATHS = {
  ellipse: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z',
  'round-rectangle': 'M4 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z',
  diamond: 'M8 .8 15.2 8 8 15.2.8 8z',
  hexagon: 'M4.3 1.8h7.4L15.4 8l-3.7 6.2H4.3L.6 8z',
  triangle: 'M8 1.5 15 14.5H1z',
};

export type Shape = keyof typeof PATHS;

export function swatch(style: { shape: Shape; color: string }) {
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
