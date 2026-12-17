// The editable list of properties that all forms share.
import { keysFor } from '../model/catalog.js';
import { h } from '../lib/dom.js';
import { isCompound, show, TYPES } from '../lib/value.js';
import { fromText, toText } from '../lib/parse.js';

export const toRow = (p) => ({ id: p.id, key: p.key, type: p.value.t, text: toText(p.value), orig: p.value, meta: p.meta });

export const blankRow = (key = '', type = 'string') => ({ key, type, text: type === 'bool' ? 'true' : '', isNew: true, untouched: key !== '' });

export function readRows(rows) {
  let ok = true;
  const props = [];
  for (const r of rows) {
    r.error = null;
    if (r.untouched) continue; // a suggested property that was left alone
    try {
      if (!r.key.trim()) {
        if (r.isNew && r.text === '') continue;
        throw new Error('Name this property');
      }
      const value = r.orig && r.type === r.orig.t && r.text === toText(r.orig) ? r.orig : fromText(r.type, r.text, r.orig);
      props.push({ id: r.id, key: r.key.trim(), value, meta: r.meta });
    } catch (e) { r.error = e.message; ok = false; }
  }
  return ok ? props : null;
}

/** The box for a value: a list for booleans, one line for most types, and more for text. */
function valueInput(r, readOnly, edited) {
  const common = { 'aria-label': `Value of ${r.key || 'new property'}`, readOnly, spellcheck: 'false', placeholder: r.untouched ? 'not set' : undefined };
  const take = (ev) => { r.text = ev.target.value; edited(); };
  if (r.type === 'bool' && !readOnly) {
    const pick = h('select', { 'aria-label': common['aria-label'], onchange: take },
      r.untouched && h('option', { value: '' }, 'not set'), h('option', {}, 'true'), h('option', {}, 'false'));
    pick.value = r.untouched ? '' : r.text;
    return pick;
  }
  if (r.type === 'string' || isCompound(r.type) || readOnly) {
    const box = h('textarea', { ...common, rows: 1, oninput: (ev) => { grow(ev.target); take(ev); } });
    box.value = r.text;
    requestAnimationFrame(() => grow(box));
    return box;
  }
  return h('input', { ...common, value: r.text, oninput: take, placeholder: r.type === 'date' ? '2026-01-31T09:30:00Z' : common.placeholder });
}

function rowEditor(r, { kind, label, changed, removed, locked }) {
  const unknown = r.orig && !TYPES.includes(r.orig.t); // a type we cannot read, so not write either
  const readOnly = locked || unknown;
  const called = r.key || 'property';
  const box = h('div', { class: `prop${r.untouched ? ' untouched' : ''}` });
  const valueBox = h('div', { class: 'value' });
  const touch = () => {
    r.untouched = false;
    box.classList.remove('untouched');
    if (r.error) { r.error = null; box.querySelector('.error')?.remove(); }
    changed();
  };
  const drawValue = () => valueBox.replaceChildren(valueInput(r, readOnly, touch));
  const type = h('select', { class: 'type', 'aria-label': `Type of ${r.key || 'new property'}`, disabled: readOnly, onchange: (ev) => {
    r.type = ev.target.value;
    if (r.type === 'bool' && r.text !== 'false') r.text = 'true';
    drawValue();
    touch();
  } }, (TYPES.includes(r.type) ? TYPES : [r.type, ...TYPES]).map((t) => h('option', { selected: t === r.type }, t)));
  const name = r.isNew ? h('input', { class: 'key', value: r.key, placeholder: 'name', 'aria-label': 'Property name', list: 'known-keys', spellcheck: 'false', oninput: (ev) => {
    r.key = ev.target.value;
    const known = keysFor(kind, label()).find((k) => k.key === r.key);
    if (known && r.text === '' && TYPES.includes(known.type)) { r.type = known.type; type.value = r.type; drawValue(); }
    touch();
  } }) : h('span', { class: 'key', title: r.key }, r.key);
  drawValue();
  box.append(h('div', { class: 'head' }, name, type,
    !locked && h('button', { class: 'icon', title: 'Remove this property', 'aria-label': `Remove ${called}`, onclick: removed }, '×')), valueBox);
  if (r.meta?.length) box.append(h('div', { class: 'meta' }, r.meta.map((m) => h('span', {}, `${m.key}: ${show(m.value)}`))));
  if (r.orig?.t === 'other') box.append(h('div', { class: 'meta' }, 'A type that the viewer cannot read, shown as text. Saving leaves it as it is.'));
  if (r.error) box.append(h('div', { class: 'error' }, r.error));
  return box;
}

/** Makes a text box as tall as its text. */
export function grow(el) {
  // In a pane that is folded away everything measures zero, so do it once it opens.
  el.classList.toggle('unmeasured', !el.offsetParent);
  if (!el.offsetParent) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
}

export function rowList(rows, opts) {
  const list = h('div', { class: 'props' });
  const draw = () => {
    list.replaceChildren(...rows.map((r) => rowEditor(r, { ...opts, removed: () => { rows.splice(rows.indexOf(r), 1); opts.changed(); draw(); } })),
      h('datalist', { id: 'known-keys' }, keysFor(opts.kind, opts.label()).map((k) => h('option', { value: k.key }))));
    if (!rows.length) list.append(h('p', { class: 'quiet' }, 'No properties.'));
    if (!opts.locked) {
      list.append(h('button', { class: 'link', onclick: () => { rows.push(blankRow()); opts.changed(); draw(); list.querySelector('.prop:last-of-type input.key')?.focus(); } }, '+ Add property'));
    }
  };
  draw();
  list.redraw = draw;
  return list;
}

export const suggest = (kind, label) => keysFor(kind, label).slice(0, 12).map((k) => blankRow(k.key, TYPES.includes(k.type) ? k.type : 'string'));
