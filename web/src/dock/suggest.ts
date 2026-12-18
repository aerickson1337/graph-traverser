// The console's list of suggestions, under the cursor as in an editor: it opens
// as you type a step, a dot or a quote, and with Ctrl+Space. ↑ ↓ choose, Tab or
// Enter take one, Escape closes it.
import { state } from '../model/state.ts';
import { get } from '../lib/api.ts';
import { h } from '../lib/dom.ts';
import { complete } from './complete.ts';
import type { Completion, Vocab } from './complete.ts';
import type { Schema } from '../api.gen.ts';

let schema: Schema | null = null;
let asked = 0;

/** The graph's labels and keys: those of the whole graph once the schema is in, and what is loaded until then. */
function vocab(): Vocab {
  if (Date.now() - asked > 60_000) { // the graph changes; a schema can take a while on a large one
    asked = Date.now();
    get('schema').then((s) => { schema = s; }, () => { /* what is loaded will do */ });
  }
  const byCount = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const v = new Map<string, number>();
  const e = new Map<string, number>();
  const keys = new Map<string, number>();
  const count = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  for (const l of schema?.vertices ?? []) { count(v, l.label, l.count); for (const p of l.props) count(keys, p.key, p.on); }
  for (const l of schema?.edges ?? []) { count(e, l.label, l.count); for (const p of l.props) count(keys, p.key, p.on); }
  for (const x of state.vertices.values()) { if (!schema) count(v, x.label); for (const p of x.props) count(keys, p.key, 0); }
  for (const x of state.edges.values()) { if (!schema) count(e, x.label); for (const p of x.props) count(keys, p.key, 0); }
  return { vertexLabels: byCount(v), edgeLabels: byCount(e), keys: byCount(keys) };
}

/** Where the cursor of a textarea is, in pixels from its top left corner, by measuring a copy of its text. */
function caretAt(box: HTMLTextAreaElement, at: number) {
  const style = getComputedStyle(box);
  const copy = h('div', { style: 'position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;top:0;left:0' });
  for (const p of ['font', 'letterSpacing', 'padding', 'border', 'boxSizing', 'width', 'lineHeight', 'tabSize'] as const) copy.style[p] = style[p];
  const mark = h('span', {}, '​');
  copy.append(box.value.slice(0, at), mark);
  document.body.append(copy);
  const top = mark.offsetTop + parseFloat(style.lineHeight || '16') - box.scrollTop;
  const left = mark.offsetLeft - box.scrollLeft;
  copy.remove();
  return { top, left };
}

/** Adds the suggestions to the console's query box. Returns whether a key was the list's to handle. */
export function suggestions(box: HTMLTextAreaElement, holder: HTMLElement) {
  const list = h('ul', { id: 'complete', role: 'listbox', 'aria-label': 'Suggestions', hidden: true });
  holder.append(list);
  box.setAttribute('aria-autocomplete', 'list');
  box.setAttribute('aria-controls', 'complete');
  let open: Completion | null = null;
  let chosen = 0;

  const close = () => {
    open = null;
    list.hidden = true;
    box.removeAttribute('aria-activedescendant');
  };
  const draw = () => {
    if (!open) { close(); return; }
    list.replaceChildren(...open.items.map((s, i) => h('li', { id: `complete-${i}`, role: 'option', 'aria-selected': String(i === chosen), class: i === chosen ? 'on' : '',
      onmousedown: (ev) => { ev.preventDefault(); take(i); } }, h('span', { class: `kind ${s.kind}` }, s.kind[0] ?? ''), h('span', { class: 'text' }, s.text), h('span', { class: 'detail' }, s.detail))));
    box.setAttribute('aria-activedescendant', `complete-${chosen}`);
    const { top, left } = caretAt(box, open.from);
    list.style.top = `${box.offsetTop + top + 2}px`;
    list.style.left = `${box.offsetLeft + Math.min(left, box.clientWidth - 260)}px`;
    list.hidden = false;
    list.children[chosen]?.scrollIntoView({ block: 'nearest' });
  };
  const show = (explicit: boolean) => {
    open = complete(box.value, box.selectionStart, vocab(), explicit);
    chosen = 0;
    draw();
  };
  const take = (i: number) => {
    const s = open?.items[i];
    if (!open || !s) return;
    box.setRangeText(s.insert, open.from, open.to, 'end');
    box.setSelectionRange(open.from + s.caret, open.from + s.caret);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    if (s.again) show(true); else close();
    box.focus();
  };

  box.addEventListener('input', (ev) => {
    const typed = ev instanceof InputEvent ? ev.data ?? '' : '';
    if (/[\w.'"]$/.test(typed)) show(false);
    else if (open) show(false);
  });
  box.addEventListener('blur', close);
  box.addEventListener('click', close);
  return (ev: KeyboardEvent): boolean => {
    if (ev.key === ' ' && ev.ctrlKey) { ev.preventDefault(); show(true); return true; }
    if (!open) return false;
    const n = open.items.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { chosen = (chosen + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; draw(); }
    else if ((ev.key === 'Enter' && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) || ev.key === 'Tab') take(chosen);
    else if (ev.key === 'Escape') close();
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight' || ev.key === 'Home' || ev.key === 'End') { close(); return false; }
    else return false;
    ev.preventDefault();
    ev.stopPropagation();
    return true;
  };
}
