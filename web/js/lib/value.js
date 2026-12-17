// Typed values: {t: type, v: text | list | pairs}. See internal/graph/value.go.
export const TYPES = ['string', 'int', 'long', 'double', 'bool', 'date', 'uuid', 'list', 'set', 'map',
  'float', 'short', 'byte', 'bigint', 'bigdecimal', 'bytes'];

export const INTS = { byte: [-128n, 127n], short: [-32768n, 32767n], int: [-2147483648n, 2147483647n],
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
