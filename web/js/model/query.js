// What is typed to search for: plain text, and terms such as status:packed,
// age:>30, name:="Ada Moss" or email: for any value. See internal/graph/query.go.
import { state } from './state.js';
import { show } from '../lib/value.js';

const WHOLE = new Set(['byte', 'short', 'int', 'long', 'bigint']);
const BROKEN = new Set(['float', 'double', 'bigdecimal']);

const TERM = /^([^\s:"]+)(:[=<>]?)("[^"]*"?|\S*)$/;

/** The names that a term can start with, lowercase, with how they are really written. */
function knownKeys() {
  const out = new Map();
  for (const map of [state.vertices, state.edges]) for (const el of map.values()) for (const p of el.props) if (!out.has(p.key.toLowerCase())) out.set(p.key.toLowerCase(), p.key);
  return out.set('label', 'label').set('id', 'id');
}

/** Reads a search. Only a name that the graph has makes a term, so a time or an address is still text. */
export function parse(typed) {
  const whole = typed.trim();
  const words = whole.match(/[^\s"]*"[^"]*"?|\S+/g) ?? [];
  const keys = whole.includes(':') ? knownKeys() : new Map();
  const terms = [];
  const rest = words.filter((word) => {
    const [, name, op, value] = TERM.exec(word) ?? [];
    const key = keys.get(name?.toLowerCase());
    if (!key) return true;
    terms.push({ key, op, value: value.replaceAll('"', '') });
    return false;
  });
  return { text: terms.length ? rest.join(' ') : whole, terms };
}

export const isEmpty = (q) => !q.text && !q.terms.length;

/** -1, 0 or 1, or NaN if the value is not of a kind that has an order with the text. */
function order(value, text) {
  if (WHOLE.has(value.t) && /^-?\d+$/.test(text)) { const [a, b] = [BigInt(value.v), BigInt(text)]; return a < b ? -1 : Number(a > b); }
  if (WHOLE.has(value.t) || BROKEN.has(value.t)) return text.trim() === '' ? NaN : Math.sign(Number(value.v) - Number(text));
  if (value.t === 'date' && /^\d{4}-\d\d-\d\d/.test(text)) return Math.sign(Date.parse(value.v) - Date.parse(text));
  return NaN;
}

function fits(value, { op, value: text }) {
  if (op === ':>') return order(value, text) > 0;
  if (op === ':<') return order(value, text) < 0;
  const [have, want] = [show(value).toLowerCase(), text.toLowerCase()];
  return op === ':=' ? have === want : have.includes(want);
}

const has = (text, q) => text.toLowerCase().includes(q);

const asText = (v) => ({ t: 'string', v });

function fitsTerm(el, term) {
  if (term.key === 'label') return fits(asText(el.label), term);
  if (term.key === 'id') return fits(asText(show(el.id)), term);
  return el.props.some((p) => p.key === term.key && fits(p.value, term));
}

/** The property that makes an element match: that of a term, or the text in its value or else in its name. */
export function matchingProp(el, { text, terms }) {
  const q = text.toLowerCase();
  const term = terms.find((t) => t.key !== 'label' && t.key !== 'id');
  if (term) return el.props.find((p) => p.key === term.key && fits(p.value, term));
  if (!q) return undefined;
  return el.props.find((p) => has(show(p.value), q)) ?? el.props.find((p) => has(p.key, q));
}

export function matches(el, query) {
  const q = query.text.toLowerCase();
  return query.terms.every((t) => fitsTerm(el, t))
    && (!q || has(el.label, q) || has(show(el.id), q) || el.props.some((p) => has(show(p.value), q) || has(p.key, q)));
}
