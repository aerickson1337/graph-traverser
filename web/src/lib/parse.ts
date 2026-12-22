// Turns what people type into typed values.
import type { Value } from '../api.gen.ts';
import { INTS, isCompound, isInt, keyOf, plain, show, type Int } from './value.ts';

/** The text an editor starts with. */
export const toText = (v: Value) => (isCompound(v.t) ? JSON.stringify(plain(v)) : typeof v.v === 'string' ? v.v : '');

/** Turns editor text into a value, or throws an Error that says what is wrong. */
export function fromText(type: string, text: string, hint?: Value): Value {
  if (type === 'null') return { t: 'null', v: null };
  if (!isCompound(type)) return scalar(type, text);
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new Error(`Not valid JSON. ${type === 'map' ? 'Example: {"a": 1}' : 'Example: ["a", "b"]'}`); }
  if (type === 'map') {
    if (json === null || typeof json !== 'object' || Array.isArray(json)) throw new Error('A map looks like {"a": 1}');
  } else if (!Array.isArray(json)) throw new Error(`A ${type} looks like ["a", "b"]`);
  // Keep the items of the old value only if it is the same kind of thing.
  const old = hint && isCompound(hint.t) && (hint.t === 'map') === (type === 'map') ? hint : undefined;
  return typedJSON(json, old ?? (type === 'map' ? { t: 'map', v: [] } : { t: type, v: [] }));
}

// JSON has fewer types than the graph. Keep the type an item had before, then the
// type its siblings have, and only then guess.
function typedJSON(json: unknown, hint?: Value): Value {
  if (Array.isArray(json)) {
    const old = hint && (hint.t === 'list' || hint.t === 'set') ? hint.v : [];
    const items = json.map((x: unknown, i) => typedJSON(x, fits(x, old[i]) ? old[i] : old.find((o) => fits(x, o))));
    const t = hint?.t === 'set' ? 'set' : 'list';
    if (t === 'set' && new Set(items.map(keyOf)).size !== items.length) throw new Error('A set cannot hold the same value twice');
    return { t, v: items };
  }
  if (json !== null && typeof json === 'object') {
    const old = hint?.t === 'map' ? hint.v : [];
    return { t: 'map', v: Object.entries(json).map(([k, x]): [Value, Value] => {
      const pair = old.find(([ok]) => show(ok) === k);
      return [pair ? pair[0] : { t: 'string', v: k }, typedJSON(x, pair && fits(x, pair[1]) ? pair[1] : undefined)];
    }) };
  }
  if (json === null) return { t: 'null', v: null };
  const flat = typeof json === 'string' ? json : JSON.stringify(json); // a number or true or false
  if (hint) return scalar(hint.t, flat);
  if (typeof json === 'boolean') return { t: 'bool', v: flat };
  if (typeof json === 'number') return number(json);
  return { t: 'string', v: flat };
}

function number(n: number): Value {
  if (!Number.isInteger(n)) return { t: 'double', v: String(n) };
  if (!Number.isSafeInteger(n)) throw new Error(`${n} is too large for JSON. Put it in quotes in a long list`);
  return { t: Math.abs(n) < 2 ** 31 ? 'int' : 'long', v: String(n) };
}

function fits(json: unknown, hint: Value | undefined) {
  if (!hint) return false;
  if (Array.isArray(json)) return hint.t === 'list' || hint.t === 'set';
  if (json !== null && typeof json === 'object') return hint.t === 'map';
  if (typeof json === 'string' && hint.t === 'string') return true;
  if (typeof json === 'boolean') return hint.t === 'bool';
  if (typeof json === 'string' && hint.t === 'bool') return false;
  if (typeof json === 'number' && !isInt(hint.t) && !['float', 'double', 'bigint', 'bigdecimal'].includes(hint.t)) return false;
  try { scalar(hint.t, String(json)); return true; } catch { return false; }
}

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

const FLOAT = /^([+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|NaN|[+-]?Inf(inity)?)$/;

// What a type accepts, and what to say when the text does not fit.
const PATTERNS: Record<string, [RegExp, string]> = {
  bool: [/^(true|false)$/, 'true or false'],
  float: [FLOAT, 'Not a number'],
  double: [FLOAT, 'Not a number'],
  bigint: [/^-?\d+$/, 'Whole numbers only'],
  bigdecimal: [DECIMAL, 'Not a number'],
  uuid: [/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, 'Not a UUID'],
  bytes: [/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/, 'Bytes are written in Base64, such as aGVsbG8='],
};

function scalar(type: string, text: string): Value {
  if (type === 'string') return { t: type, v: text };
  const s = text.trim();
  if (s === '') throw new Error(`Enter a ${type}, or remove the property`);
  if (isInt(type)) return integer(type, s);
  if (type === 'date') return date(s);
  const [pattern, problem] = PATTERNS[type] ?? [/^/, ''];
  if (!pattern.test(s)) throw new Error(problem);
  if ((type === 'float' || type === 'double') && tooLarge(type, s)) throw new Error(`Too large for ${type}. Try ${type === 'float' ? 'double' : 'bigdecimal'}`);
  return { t: type, v: type === 'uuid' ? s.toLowerCase() : s } as Value;
}

/** Whether a number becomes infinite in this type, though it was not written so. */
const tooLarge = (type: 'float' | 'double', s: string) => /\d/.test(s) && !Number.isFinite(type === 'float' ? Math.fround(Number(s)) : Number(s));

function integer(type: Int, s: string): Value {
  if (!/^[+-]?\d+$/.test(s)) throw new Error('Whole numbers only');
  const n = BigInt(s.replace('+', ''));
  const [lo, hi] = INTS[type];
  if (n < lo || n > hi) throw new Error(`Too large for ${type}${type === 'long' ? '' : '. Try long'}`);
  return { t: type, v: n.toString() };
}

function date(s: string): Value {
  const local = /^\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d(\.\d+)?)?)?$/.test(s);
  const d = new Date(local ? `${s.length > 10 ? s.replace(' ', 'T') : `${s}T00:00`}Z` : s);
  if (Number.isNaN(d.getTime())) throw new Error('Use a UTC time like 2026-01-31T09:30:00Z');
  return { t: 'date', v: d.toISOString() };
}
