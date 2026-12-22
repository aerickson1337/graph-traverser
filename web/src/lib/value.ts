// Typed values: {t: type, v: text | list | pairs}. See internal/graph/value.go.
import type { Value } from '../api.gen.ts';

/** The types a value can be given in a form. */
export const TYPES = ['string', 'int', 'long', 'double', 'bool', 'date', 'uuid', 'list', 'set', 'map',
  'float', 'short', 'byte', 'bigint', 'bigdecimal', 'bytes'] as const;

export type Editable = (typeof TYPES)[number];

export const isEditable = (t: string): t is Editable => (TYPES as readonly string[]).includes(t);

/** Whether a value can be sent back. No form offers null, but one that is there can stay, or change into something else. */
export const isWritable = (t: string) => t === 'null' || isEditable(t);

export const INTS = { byte: [-128n, 127n], short: [-32768n, 32767n], int: [-2147483648n, 2147483647n],
  long: [-(2n ** 63n), 2n ** 63n - 1n] } as const satisfies Record<string, readonly [bigint, bigint]>;

export type Int = keyof typeof INTS;

export const isInt = (t: string): t is Int => Object.hasOwn(INTS, t);

export const keyOf = (v: Value) => (typeof v.v === 'string' ? `${v.t}:${v.v}` : JSON.stringify(v));

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const isCompound = (t: string): t is 'list' | 'set' | 'map' => t === 'list' || t === 'set' || t === 'map';

export const text = (v: string): Value => ({ t: 'string', v });

/** One line of text for people to read. */
export function show(v: Value | undefined): string {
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
    default: return v.v;
  }
}

export type Plain = null | boolean | number | string | Plain[] | { [key: string]: Plain };

/** Plain JSON for a value, used as the text of lists, sets and maps. */
export function plain(v: Value): Plain {
  switch (v.t) {
    case 'null': return null;
    case 'bool': return v.v === 'true';
    case 'list': case 'set': case 'path': return v.v.map(plain);
    case 'map': return Object.fromEntries(v.v.map(([k, x]) => [show(k), plain(x)]));
    case 'byte': case 'short': case 'int': case 'long': case 'float': case 'double': {
      const n = Number(v.v);
      // Text that a JSON number would change stays text.
      if (!Number.isFinite(n) || (isInt(v.t) && !Number.isSafeInteger(n))) return v.v;
      return n;
    }
    case 'vertex': return { id: plain(v.v.id), label: v.v.label };
    case 'edge': return { id: plain(v.v.id), label: v.v.label, out: plain(v.v.out), in: plain(v.v.in) };
    case 'property': return { [v.v.key]: plain(v.v.value) };
    default: return v.v;
  }
}

/** An element as JSON for use elsewhere. A property with several values becomes a list. */
export function elementJSON(el: { id: Value; label: string; out?: Value; in?: Value; props: { key: string; value: Value }[] }) {
  const properties: Record<string, Plain> = {};
  for (const key of new Set(el.props.map((p) => p.key))) {
    const values = el.props.filter((p) => p.key === key).map((p) => plain(p.value));
    properties[key] = values.length > 1 ? values : values[0] ?? null;
  }
  return { id: plain(el.id), label: el.label, ...(el.out && el.in && { out: plain(el.out), in: plain(el.in) }), properties };
}
