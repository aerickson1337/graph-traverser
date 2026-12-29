// The editable list of properties that all forms share.
import { keysFor } from '../model/catalog.ts';
import { h } from '../lib/dom.ts';
import { isCompound, isEditable, isWritable, show, TYPES } from '../lib/value.ts';
import { fromText, toText } from '../lib/parse.ts';
import type { Kind, Prop, Row } from '../model/types.ts';

export const toRow = (p: Prop): Row => ({ id: p.id, key: p.key, type: p.value.t, text: toText(p.value), orig: p.value, meta: p.meta });

export const blankRow = (key = '', type = 'string'): Row => ({ key, type, text: type === 'bool' ? 'true' : '', isNew: true, untouched: key !== '' });

/** The properties that the rows say, or null if a row is wrong. Each such row gets its error. */
export function readRows(rows: Row[]): Prop[] | null {
  let ok = true;
  const props: Prop[] = [];
  for (const r of rows) {
    r.error = null;
    if (r.untouched) continue; // a suggested property that was left alone
    try {
      if (!r.key.trim()) {
        if (r.isNew && r.text === '') continue;
        throw new Error('Name this property');
      }
      const value = r.orig && r.type === r.orig.t && r.text === toText(r.orig) ? r.orig : fromText(r.type, r.text, r.orig);
      props.push({ ...(r.id && { id: r.id }), key: r.key.trim(), value, ...(r.meta && { meta: r.meta }) });
    } catch (e) { r.error = e instanceof Error ? e.message : String(e); ok = false; }
  }
  return ok ? props : null;
}

/** Whether a property is there more than once, which only a vertex can have. */
export const repeats = (props: Prop[]) => new Set(props.map((p) => p.key)).size !== props.length;

export const ONE_VALUE = 'An edge can hold only one value per property name.';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** The box for a value: a list for booleans, one line for most types, and more for text. */
function valueInput(r: Row, readOnly: boolean, edited: () => void) {
  const common = { 'aria-label': `Value of ${r.key || 'new property'}`, readOnly, spellcheck: 'false', placeholder: r.untouched ? 'not set' : undefined };
  const take = (ev: { currentTarget: Field }) => { r.text = ev.currentTarget.value; edited(); };
  if (r.type === 'null') return h('input', { ...common, value: 'null', readOnly: true, title: 'Choose another type to give it a value' });
  if (r.type === 'bool' && !readOnly) {
    const pick = h('select', { 'aria-label': common['aria-label'], onchange: take },
      r.untouched && h('option', { value: '' }, 'not set'), h('option', {}, 'true'), h('option', {}, 'false'));
    pick.value = r.untouched ? '' : r.text;
    return pick;
  }
  if (r.type === 'string' || isCompound(r.type) || readOnly) {
    const box = h('textarea', { ...common, rows: 1, oninput: (ev) => { grow(ev.currentTarget); take(ev); } });
    box.value = r.text;
    requestAnimationFrame(() => grow(box));
    return box;
  }
  return h('input', { ...common, value: r.text, oninput: take, placeholder: r.type === 'date' ? '2026-01-31T09:30:00Z' : common.placeholder });
}

interface Opts {
  kind: Kind;
  label: () => string; // the label the element has, or will have
  changed: () => void;
  locked?: boolean; // only to read
}

/** A property for who can only read it: its name and its value, and no boxes. */
const fact = (r: Row) => h('div', {}, h('dt', {}, r.key),
  h('dd', { title: r.type }, h('div', { class: 'text' }, r.type === 'null' ? h('span', { class: 'quiet' }, 'null') : r.text || h('span', { class: 'quiet' }, 'empty')),
    r.meta?.length ? h('div', { class: 'meta' }, r.meta.map((m) => h('span', {}, `${m.key}: ${show(m.value)}`))) : null));

function rowEditor(r: Row, { kind, label, changed }: Opts, removed: () => void) {
  const readOnly = r.orig !== undefined && !isWritable(r.orig.t); // a type we cannot read, so not write either
  const called = r.key || 'property';
  const box = h('div', { class: `prop${r.untouched ? ' untouched' : ''}` });
  const valueBox = h('div', { class: 'value', onfocusout: () => check() });
  const touch = () => {
    r.untouched = false;
    box.classList.remove('untouched');
    r.error = null;
    drawError();
    changed();
  };
  const drawError = () => {
    box.querySelector('.error')?.remove();
    if (r.error) box.append(h('div', { class: 'error' }, r.error));
  };
  // Says what is wrong with a value once it is left. An empty or a nameless one may not be finished.
  const check = () => {
    if (readOnly || r.untouched || !r.key.trim() || !r.text.trim()) return;
    readRows([r]);
    drawError();
  };
  const drawValue = () => valueBox.replaceChildren(valueInput(r, readOnly, touch));
  const had = r.orig && !isEditable(r.orig.t) ? r.orig.t : null;
  const types: readonly string[] = had ? [had, ...TYPES] : TYPES;
  const type = h('select', { class: 'type', 'aria-label': `Type of ${r.key || 'new property'}`, disabled: readOnly, onchange: (ev) => {
    r.type = ev.currentTarget.value;
    if (r.type === 'bool' && r.text !== 'false') r.text = 'true';
    if (r.type === 'null') r.text = '';
    drawValue();
    touch();
    check();
  } }, types.map((t) => h('option', { selected: t === r.type }, t)));
  const name = r.isNew ? h('input', { class: 'key', value: r.key, placeholder: 'name', 'aria-label': 'Property name', list: 'known-keys', spellcheck: 'false', oninput: (ev) => {
    r.key = ev.currentTarget.value;
    const known = keysFor(kind, label()).find((k) => k.key === r.key);
    if (known && r.text === '' && isEditable(known.type)) { r.type = known.type; type.value = r.type; drawValue(); }
    touch();
  } }) : h('span', { class: 'key', title: r.key }, r.key);
  drawValue();
  box.append(h('div', { class: 'head' }, name, type,
    h('button', { class: 'icon', title: 'Remove this property', 'aria-label': `Remove ${called}`, onclick: removed }, '×')), valueBox);
  if (r.meta?.length) box.append(h('div', { class: 'meta' }, r.meta.map((m) => h('span', {}, `${m.key}: ${show(m.value)}`))));
  if (r.orig?.t === 'other') box.append(h('div', { class: 'meta' }, 'A type that the viewer can only show, as text. Saving leaves it as it is.'));
  drawError();
  return box;
}

/** Makes a text box as tall as its text. */
export function grow(el: HTMLElement) {
  // In a pane that is folded away everything measures zero, so do it once it opens.
  el.classList.toggle('unmeasured', !el.offsetParent);
  if (!el.offsetParent) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
}

/** The list of rows, which can draw itself again. */
export type RowList = HTMLDivElement & { redraw: () => void };

export function rowList(rows: Row[], opts: Opts): RowList {
  const list = h('div', { class: 'props' });
  const draw = () => {
    if (opts.locked) { list.replaceChildren(rows.length ? h('dl', { class: 'facts' }, rows.map(fact)) : h('p', { class: 'quiet' }, 'No properties.')); return; }
    list.replaceChildren(...rows.map((r) => rowEditor(r, opts, () => { rows.splice(rows.indexOf(r), 1); opts.changed(); draw(); })),
      h('datalist', { id: 'known-keys' }, keysFor(opts.kind, opts.label()).map((k) => h('option', { value: k.key }))));
    if (!rows.length) list.append(h('p', { class: 'quiet' }, 'No properties.'));
    list.append(h('button', { class: 'link', onclick: () => { rows.push(blankRow()); opts.changed(); draw(); list.querySelector<HTMLInputElement>('.prop:last-of-type input.key')?.focus(); } }, '+ Add property'));
  };
  draw();
  return Object.assign(list, { redraw: draw });
}

export const suggest = (kind: Kind, label: string) => keysFor(kind, label).slice(0, 12).map((k) => blankRow(k.key, isEditable(k.type) ? k.type : 'string'));
