// A box to type a value in, with those that the graph has under it. It starts with some
// that were read before, and looks through the whole graph for what one types.
import { post } from '../lib/api.ts';
import { h } from '../lib/dom.ts';
import { show } from '../lib/value.ts';
import { later } from './controls.ts';
import type { From } from '../model/build.ts';

const SHOWN = 50;

/** The values of a property that have this text in them, of up to 50 elements. */
async function valuesLike({ kind, label }: From, key: string, text: string) {
  const found = await post('search', { text: '', terms: [{ key: 'label', op: ':=', value: label }, { key, op: ':', value: text }] });
  return (kind === 'V' ? found.vertices : found.edges).flatMap((el) => el.props).filter((p) => p.key === key).map((p) => show(p.value));
}

export function valueBox(its: From, key: string, known: string[], value: string, chosen: (text: string) => void) {
  let more: string[] = []; // what the graph had for the text there is now
  let asking = false;
  let active = -1;
  let turn = 0;
  const list = h('ul', { id: 'value-list', role: 'listbox', 'aria-label': `Values of ${key}`, hidden: true });
  const box = h('input', { 'data-key': 'value', role: 'combobox', 'aria-label': `Value of ${key}`, 'aria-autocomplete': 'list', 'aria-controls': 'value-list', 'aria-expanded': 'false', autocomplete: 'off', spellcheck: 'false', required: true, placeholder: 'type to search', value });

  const spinner = h('span', { class: 'spinner small', 'aria-hidden': 'true', hidden: true }); // in the box, since the list may be long

  const fitting = () => {
    const text = box.value.toLowerCase();
    return [...new Set([...known, ...more])].filter((v) => v.length <= 80 && v.toLowerCase().includes(text)).slice(0, SHOWN);
  };
  const open = (now: boolean) => {
    spinner.hidden = !asking;
    list.hidden = !now;
    box.setAttribute('aria-expanded', String(now));
    if (!now) { active = -1; box.removeAttribute('aria-activedescendant'); return; }
    const values = fitting();
    active = Math.min(active, values.length - 1);
    list.replaceChildren(...values.map((v, i) => h('li', { id: `value-${i}`, role: 'option', 'aria-selected': String(i === active), onmousedown: (ev) => { ev.preventDefault(); take(v); } }, v)),
      ...(asking ? [h('li', { class: 'quiet' }, 'Searching the graph…')]
        : !values.length ? [h('li', { class: 'quiet' }, `No ${its.label} has a ${key} like that.`)]
          : values.length === SHOWN || !box.value ? [h('li', { class: 'quiet' }, 'Type to find more.')] : []));
    if (active >= 0) { box.setAttribute('aria-activedescendant', `value-${active}`); list.children[active]?.scrollIntoView({ block: 'nearest' }); } else box.removeAttribute('aria-activedescendant');
  };
  const take = (v: string) => { turn++; asking = false; box.value = v; chosen(v); open(false); };
  const search = later(() => void look(), 250);

  async function look() {
    const mine = turn;
    if (!asking) return;
    let found: string[] = [];
    try { found = await valuesLike(its, key, box.value); } catch { /* what is known will do */ }
    if (mine !== turn) return; // something else was typed, or one was taken
    more = found;
    asking = false;
    open(!list.hidden);
  }

  box.addEventListener('input', () => {
    turn++;
    active = -1;
    asking = box.value !== '';
    chosen(box.value);
    open(true);
    search();
  });
  box.addEventListener('focus', () => { open(true); });
  box.addEventListener('click', () => { if (list.hidden) open(true); });
  box.addEventListener('blur', () => { open(false); });
  box.addEventListener('keydown', (ev) => {
    const n = fitting().length;
    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && n) {
      const step = ev.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 ? (step > 0 ? 0 : n - 1) : (active + step + n) % n;
      open(true);
    } else if (ev.key === 'Enter' && !list.hidden && active >= 0) take(fitting()[active] ?? box.value);
    else if (ev.key === 'Escape' && !list.hidden) { open(false); ev.stopPropagation(); } else return;
    ev.preventDefault();
  });
  return h('span', { class: 'combo' }, box, spinner, list);
}
