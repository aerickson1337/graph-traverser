// What is typed to search for: plain text, and terms such as status:packed,
// age:>30, name:="Ada Moss" or email: for any value. See internal/graph/query.go.
import { state } from './state.ts';
import { show, text as asText } from '../lib/value.ts';
import type { Query, Term } from '../api.gen.ts';
import type { Prop, Value } from './types.ts';

const WHOLE = new Set(['byte', 'short', 'int', 'long', 'bigint']);
const BROKEN = new Set(['float', 'double', 'bigdecimal']);

const TERM = /^([^\s:"]+)(:[=<>]?)("[^"]*"?|\S*)$/;

/** The names that a term can start with, lowercase, with how they are really written. */
function knownKeys() {
  const out = new Map<string, string>();
  for (const map of [state.vertices, state.edges]) for (const el of map.values()) for (const p of el.props) if (!out.has(p.key.toLowerCase())) out.set(p.key.toLowerCase(), p.key);
  return out.set('label', 'label').set('id', 'id');
}

/** Reads a search. Only a name that the graph has makes a term, so a time or an address is still text. */
export function parse(typed: string): Query {
  const whole = typed.trim();
  const words = whole.match(/[^\s"]*"[^"]*"?|\S+/g) ?? [];
  const keys = whole.includes(':') ? knownKeys() : new Map<string, string>();
  const terms: Term[] = [];
  const rest = words.filter((word) => {
    const [, name = '', op = '', value = ''] = TERM.exec(word) ?? [];
    const key = keys.get(name.toLowerCase());
    if (!key) return true;
    terms.push({ key, op: op as Term['op'], value: value.replaceAll('"', '') });
    return false;
  });
  return { text: terms.length ? rest.join(' ') : whole, terms };
}

export const isEmpty = (q: Query) => !q.text && !q.terms.length;

/** -1, 0 or 1, or NaN if the value is not of a kind that has an order with the text. */
function order(value: Value, text: string) {
  if (typeof value.v !== 'string') return NaN;
  if (WHOLE.has(value.t) && /^-?\d+$/.test(text)) { const [a, b] = [BigInt(value.v), BigInt(text)]; return a < b ? -1 : Number(a > b); }
  if (WHOLE.has(value.t) || BROKEN.has(value.t)) return text.trim() === '' ? NaN : Math.sign(Number(value.v) - Number(text));
  if (value.t === 'date' && /^\d{4}-\d\d-\d\d/.test(text)) return Math.sign(Date.parse(value.v) - Date.parse(text));
  return NaN;
}

/** The number or date that a :> or :< term compares with, as the server reads it, or null if it is neither. */
function bound(text: string) {
  if (/^-?\d+$/.test(text)) return text;
  if (text.trim() !== '' && !Number.isNaN(Number(text))) return String(Number(text));
  if (!/^\d{4}-\d\d-\d\d/.test(text) || Number.isNaN(Date.parse(text))) return null;
  return text.length === 10 ? text : new Date(text).toISOString(); // a time without a zone is that of this browser
}

/** The search to send to the server, or null if nothing can match, as here. */
export function forServer({ text, terms }: Query): Query | null {
  const out: Term[] = [];
  for (const t of terms) {
    const compares = t.op === ':>' || t.op === ':<';
    if (compares && isName(t)) return null; // a label or an id is text, which has no order
    const value = compares ? bound(t.value) : t.value;
    if (value === null) return null;
    out.push({ ...t, value });
  }
  return { text, terms: out };
}

const isName = (t: Term) => t.key === 'label' || t.key === 'id';

function fits(value: Value, { op, value: text }: Term) {
  if (op === ':>') return order(value, text) > 0;
  if (op === ':<') return order(value, text) < 0;
  const [have, want] = [show(value).toLowerCase(), text.toLowerCase()];
  return op === ':=' ? have === want : have.includes(want);
}

const has = (text: string, q: string) => text.toLowerCase().includes(q);

/** What a search looks at. */
interface Searchable { id: Value; label: string; props: Prop[] }

function fitsTerm(el: Searchable, term: Term) {
  if (term.key === 'label') return fits(asText(el.label), term);
  if (term.key === 'id') return fits(asText(show(el.id)), term);
  return el.props.some((p) => p.key === term.key && fits(p.value, term));
}

/** The property that makes an element match: that of a term, or the text in its value or else in its name. */
export function matchingProp(el: Searchable, { text, terms }: Query) {
  const q = text.toLowerCase();
  const term = terms.find((t) => !isName(t));
  if (term) return el.props.find((p) => p.key === term.key && fits(p.value, term));
  if (!q) return undefined;
  return el.props.find((p) => has(show(p.value), q)) ?? el.props.find((p) => has(p.key, q));
}

export function matches(el: Searchable, query: Query) {
  const q = query.text.toLowerCase();
  return query.terms.every((t) => fitsTerm(el, t))
    && (!q || has(el.label, q) || has(show(el.id), q) || el.props.some((p) => has(show(p.value), q) || has(p.key, q)));
}
