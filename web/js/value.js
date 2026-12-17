// Typed values: {t: type, v: text | list | pairs}. See internal/graph/value.go.

export const TYPES = ['string', 'int', 'long', 'double', 'bool', 'date', 'uuid', 'list', 'set', 'map',
  'float', 'short', 'byte', 'bigint', 'bigdecimal', 'bytes'];

const INTS = { byte: [-128n, 127n], short: [-32768n, 32767n], int: [-2147483648n, 2147483647n],
  long: [-(2n ** 63n), 2n ** 63n - 1n] };

export const keyOf = (v) => (typeof v.v === 'string' ? `${v.t}:${v.v}` : JSON.stringify(v));
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const isCompound = (t) => t === 'list' || t === 'set' || t === 'map';

/** One line of text for people to read. */
export function show(v) {
  if (!v) return '';
  switch (v.t) {
    case 'null': return 'null';
    case 'list': return `[${v.v.map(show).join(', ')}]`;
    case 'set': return `{${v.v.map(show).join(', ')}}`;
    case 'map': return `{${v.v.map(([k, x]) => `${show(k)}: ${show(x)}`).join(', ')}}`;
    case 'vertex': return `v[${show(v.v.id)}] ${v.v.label}`;
    case 'edge': return `e[${show(v.v.id)}] ${show(v.v.out)} –${v.v.label}→ ${show(v.v.in)}`;
    case 'property': return `${v.v.key}: ${show(v.v.value)}`;
    case 'path': return v.v.map(show).join('  →  ');
    default: return String(v.v);
  }
}

/** Plain JSON for a value, used as the text of lists, sets and maps. */
export function plain(v) {
  switch (v.t) {
    case 'null': return null;
    case 'bool': return v.v === 'true';
    case 'list': case 'set': return v.v.map(plain);
    case 'map': return Object.fromEntries(v.v.map(([k, x]) => [show(k), plain(x)]));
    case 'byte': case 'short': case 'int': case 'long': case 'float': case 'double': {
      const n = Number(v.v);
      // Text that a JSON number would change stays text.
      if (!Number.isFinite(n) || (v.t in INTS && !Number.isSafeInteger(n))) return v.v;
      return n;
    }
    case 'vertex': case 'edge':
      return Object.fromEntries(Object.entries(v.v).map(([k, x]) => [k, typeof x === 'string' ? x : plain(x)]));
    case 'property': return { [v.v.key]: plain(v.v.value) };
    case 'path': return v.v.map(plain);
    default: return v.v;
  }
}

/** An element as JSON for use elsewhere. A property with several values becomes a list. */
export function elementJSON(el) {
  const properties = {};
  for (const key of new Set(el.props.map((p) => p.key))) {
    const values = el.props.filter((p) => p.key === key).map((p) => plain(p.value));
    properties[key] = values.length > 1 ? values : values[0];
  }
  return { id: plain(el.id), label: el.label, ...(el.out && { out: plain(el.out), in: plain(el.in) }), properties };
}

/** The text an editor starts with. */
export const toText = (v) => (isCompound(v.t) ? JSON.stringify(plain(v)) : String(v.v ?? ''));

/** Turns editor text into a value, or throws an Error that says what is wrong. */
export function fromText(type, text, hint) {
  if (!isCompound(type)) return scalar(type, text);
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Not valid JSON. ${type === 'map' ? 'Example: {"a": 1}' : 'Example: ["a", "b"]'}`); }
  if (type === 'map') {
    if (json === null || typeof json !== 'object' || Array.isArray(json)) throw new Error('A map looks like {"a": 1}');
  } else if (!Array.isArray(json)) throw new Error(`A ${type} looks like ["a", "b"]`);
  return typedJSON(json, { ...(hint ?? {}), t: type, v: hint && isCompound(hint.t) && (hint.t === 'map') === (type === 'map') ? hint.v : [] });
}

// JSON has fewer types than the graph. Keep the type an item had before, then the
// type its siblings have, and only then guess.
function typedJSON(json, hint) {
  if (Array.isArray(json)) {
    const old = hint && (hint.t === 'list' || hint.t === 'set') ? hint.v : [];
    const items = json.map((x, i) => typedJSON(x, fits(x, old[i]) ? old[i] : old.find((o) => fits(x, o))));
    const t = hint?.t === 'set' ? 'set' : 'list';
    if (t === 'set' && new Set(items.map(keyOf)).size !== items.length) throw new Error('A set cannot hold the same value twice');
    return { t, v: items };
  }
  if (json !== null && typeof json === 'object') {
    const old = hint?.t === 'map' ? hint.v : [];
    return { t: 'map', v: Object.entries(json).map(([k, x]) => {
      const pair = old.find(([ok]) => show(ok) === k);
      return [pair ? pair[0] : { t: 'string', v: k }, typedJSON(x, fits(x, pair?.[1]) ? pair[1] : undefined)];
    }) };
  }
  if (json === null) throw new Error('null cannot be stored inside a list or map');
  if (hint) return scalar(hint.t, String(json));
  if (typeof json === 'boolean') return { t: 'bool', v: String(json) };
  if (typeof json === 'number') {
    if (!Number.isInteger(json)) return { t: 'double', v: String(json) };
    if (!Number.isSafeInteger(json)) throw new Error(`${json} is too large for JSON. Put it in quotes in a long list`);
    return { t: Math.abs(json) < 2 ** 31 ? 'int' : 'long', v: String(json) };
  }
  return { t: 'string', v: json };
}

function fits(json, hint) {
  if (!hint) return false;
  if (Array.isArray(json)) return hint.t === 'list' || hint.t === 'set';
  if (json !== null && typeof json === 'object') return hint.t === 'map';
  if (typeof json === 'string' && hint.t === 'string') return true;
  if (typeof json === 'boolean') return hint.t === 'bool';
  if (typeof json === 'string' && hint.t === 'bool') return false;
  if (typeof json === 'number' && !(hint.t in INTS) && !['float', 'double', 'bigint', 'bigdecimal'].includes(hint.t)) return false;
  try { scalar(hint.t, String(json)); return true; } catch { return false; }
}

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const FLOAT = /^([+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|NaN|[+-]?Inf(inity)?)$/;

// What a type accepts, and what to say when the text does not fit.
const PATTERNS = {
  bool: [/^(true|false)$/, 'true or false'],
  float: [FLOAT, 'Not a number'],
  double: [FLOAT, 'Not a number'],
  bigint: [/^-?\d+$/, 'Whole numbers only'],
  bigdecimal: [DECIMAL, 'Not a number'],
  uuid: [/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, 'Not a UUID'],
};

function scalar(type, text) {
  if (type === 'string') return { t: type, v: text };
  const s = text.trim();
  if (s === '') throw new Error(`Enter a ${type}, or remove the property`);
  if (type in INTS) return integer(type, s);
  if (type === 'date') return date(s);
  const [pattern, problem] = PATTERNS[type] ?? [/^/, ''];
  if (!pattern.test(s)) throw new Error(problem);
  return { t: type, v: type === 'uuid' ? s.toLowerCase() : s };
}

function integer(type, s) {
  if (!/^[+-]?\d+$/.test(s)) throw new Error('Whole numbers only');
  const n = BigInt(s.replace('+', ''));
  const [lo, hi] = INTS[type];
  if (n < lo || n > hi) throw new Error(`Too large for ${type}${type === 'long' ? '' : '. Try long'}`);
  return { t: type, v: n.toString() };
}

function date(s) {
  const local = /^\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d(\.\d+)?)?)?$/.test(s);
  const d = new Date(local ? `${s.length > 10 ? s.replace(' ', 'T') : `${s}T00:00`}Z` : s);
  if (Number.isNaN(d.getTime())) throw new Error('Use a UTC time like 2026-01-31T09:30:00Z');
  return { t: 'date', v: d.toISOString() };
}
