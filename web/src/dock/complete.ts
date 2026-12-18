// What to offer as the console's query is typed: Gremlin's steps after a dot,
// predicates and tokens, and the graph's own labels and property keys inside the
// quotes of the steps that take them. It only looks at the text: it is not a
// parser, and does not need the query to be whole.

/** The graph's own words: labels by how common they are, and property keys. */
export interface Vocab {
  vertexLabels: string[];
  edgeLabels: string[];
  keys: string[];
}

export type Kind = 'step' | 'label' | 'key' | 'predicate' | 'token' | 'source';

export interface Suggestion {
  text: string; // as listed
  insert: string; // what replaces the typed part
  caret: number; // where the cursor goes, from the start of insert
  kind: Kind;
  detail: string;
  again: boolean; // offer more at once after it, as inside the quotes it opens
}

/** What to offer at the cursor: the text from..to is what was typed of it. */
export interface Completion {
  from: number;
  to: number;
  items: Suggestion[];
}

// Steps of a traversal, with what they take. Those without an argument most of
// the time get the cursor after their parentheses.
const STEPS: Record<string, string> = {
  V: 'V(ids…)', E: 'E(ids…)', addE: 'addE(label)', addV: 'addV(label)', aggregate: 'aggregate(key)', and: 'and(traversals…)', as: 'as(name)',
  asString: 'asString()', barrier: 'barrier()', both: 'both(edgeLabels…)', bothE: 'bothE(edgeLabels…)', bothV: 'bothV()', branch: 'branch(traversal)',
  by: 'by(key | traversal | order)', cap: 'cap(key)', choose: 'choose(cond, true, false)', coalesce: 'coalesce(traversals…)', coin: 'coin(probability)',
  concat: 'concat(strings…)', constant: 'constant(value)', count: 'count()', cyclicPath: 'cyclicPath()', dateAdd: 'dateAdd(unit, n)', dateDiff: 'dateDiff(date)',
  dedup: 'dedup()', drop: 'drop()', element: 'element()', elementMap: 'elementMap(keys…)', emit: 'emit()', explain: 'explain()', fail: 'fail(message)',
  filter: 'filter(traversal)', flatMap: 'flatMap(traversal)', fold: 'fold()', format: 'format(text)', from: 'from(label | traversal)', group: 'group()',
  groupCount: 'groupCount()', has: 'has(key, value)', hasId: 'hasId(ids…)', hasKey: 'hasKey(keys…)', hasLabel: 'hasLabel(labels…)', hasNext: 'hasNext()',
  hasNot: 'hasNot(key)', hasValue: 'hasValue(values…)', id: 'id()', identity: 'identity()', in: 'in(edgeLabels…)', inE: 'inE(edgeLabels…)', inV: 'inV()',
  index: 'index()', inject: 'inject(values…)', is: 'is(value | predicate)', iterate: 'iterate()', key: 'key()', label: 'label()', length: 'length()',
  limit: 'limit(n)', local: 'local(traversal)', loops: 'loops()', lTrim: 'lTrim()', map: 'map(traversal)', match: 'match(traversals…)', math: 'math(expression)',
  max: 'max()', mean: 'mean()', mergeE: 'mergeE(map)', mergeV: 'mergeV(map)', min: 'min()', next: 'next()', none: 'none()', not: 'not(traversal)',
  option: 'option(key, traversal)', optional: 'optional(traversal)', or: 'or(traversals…)', order: 'order()', otherV: 'otherV()', out: 'out(edgeLabels…)',
  outE: 'outE(edgeLabels…)', outV: 'outV()', path: 'path()', profile: 'profile()', project: 'project(keys…)', properties: 'properties(keys…)',
  property: 'property(key, value)', propertyMap: 'propertyMap(keys…)', range: 'range(low, high)', repeat: 'repeat(traversal)', replace: 'replace(old, new)',
  reverse: 'reverse()', rTrim: 'rTrim()', sack: 'sack()', sample: 'sample(n)', select: 'select(names…)', sideEffect: 'sideEffect(traversal)',
  simplePath: 'simplePath()', skip: 'skip(n)', split: 'split(separator)', store: 'store(key)', subgraph: 'subgraph(key)', substring: 'substring(start, end)',
  sum: 'sum()', tail: 'tail(n)', timeLimit: 'timeLimit(ms)', times: 'times(n)', to: 'to(label | traversal)', toList: 'toList()', toLower: 'toLower()',
  toUpper: 'toUpper()', tree: 'tree()', trim: 'trim()', unfold: 'unfold()', union: 'union(traversals…)', until: 'until(traversal)', value: 'value()',
  valueMap: 'valueMap(keys…)', values: 'values(keys…)', where: 'where(traversal | predicate)', with: 'with(key, value)',
};

const SOURCE = ['V', 'E', 'addV', 'addE', 'inject', 'mergeV', 'mergeE', 'with', 'withSack', 'withSideEffect', 'withStrategies', 'withoutStrategies', 'tx'];

// After these words and a dot: the members of Gremlin's enums and classes.
const MEMBERS: Record<string, [Kind, string[]]> = {
  P: ['predicate', ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'inside', 'outside', 'between', 'within', 'without', 'not']],
  TextP: ['predicate', ['startingWith', 'endingWith', 'containing', 'notStartingWith', 'notEndingWith', 'notContaining', 'regex', 'notRegex']],
  T: ['token', ['id', 'label', 'key', 'value']],
  Order: ['token', ['asc', 'desc', 'shuffle']],
  Scope: ['token', ['local', 'global']],
  Column: ['token', ['keys', 'values']],
  Cardinality: ['token', ['single', 'list', 'set']],
  Direction: ['token', ['OUT', 'IN', 'BOTH']],
  Pop: ['token', ['first', 'last', 'all', 'mixed']],
};

// Inside a call, without a dot: what Gremlin's console imports by itself.
const BARE: [Kind, string[]][] = [
  ['source', ['__']],
  ['predicate', [...(MEMBERS.P?.[1] ?? []), ...(MEMBERS.TextP?.[1] ?? [])]],
  ['token', ['id', 'label', 'asc', 'desc', 'shuffle', 'local', 'global', 'keys', 'values', 'single', 'list', 'set', 'first', 'last', 'all']],
];

// The steps whose arguments are labels or property keys: which, by position.
type Wants = 'vertexLabel' | 'edgeLabel' | 'anyLabel' | 'key';
const ARGS: Record<string, Wants[]> = {
  hasLabel: ['anyLabel'], addV: ['vertexLabel'], addE: ['edgeLabel'],
  out: ['edgeLabel'], in: ['edgeLabel'], both: ['edgeLabel'], outE: ['edgeLabel'], inE: ['edgeLabel'], bothE: ['edgeLabel'],
  has: ['key', 'key'], hasKey: ['key'], hasNot: ['key'], values: ['key'], properties: ['key'], valueMap: ['key'], elementMap: ['key'],
  propertyMap: ['key'], property: ['key'], by: ['key'], project: ['key'],
};
// Every argument of these is the same kind, as in hasLabel('a', 'b').
const ALL_ARGS = new Set(['hasLabel', 'out', 'in', 'both', 'outE', 'inE', 'bothE', 'hasKey', 'values', 'properties', 'valueMap', 'elementMap', 'propertyMap', 'project']);

const NO_ARGS = new Set(Object.entries(STEPS).filter(([, sig]) => sig.endsWith('()')).map(([name]) => name));
const QUOTED = new Set(Object.keys(ARGS).filter((s) => s !== 'by' && s !== 'property'));

const isWord = (c: string | undefined) => c !== undefined && /[\w$]/.test(c);

/** Whether the cursor is in a string, and where that string's text starts. */
function inString(text: string, cursor: number): { start: number; quote: string } | null {
  let open: { start: number; quote: string } | null = null;
  for (let i = 0; i < cursor; i++) {
    const c = text[i] ?? '';
    if (open) {
      if (c === '\\') i++;
      else if (c === open.quote) open = null;
    } else if (c === "'" || c === '"') open = { start: i + 1, quote: c };
  }
  return open;
}

/** The call whose parentheses hold pos: its name, where its parenthesis is, and which argument pos is in. */
function enclosing(text: string, pos: number): { name: string; open: number; arg: number } | null {
  let depth = 0;
  let arg = 0;
  let quote: string | null = null;
  for (let i = pos - 1; i >= 0; i--) {
    const c = text[i] ?? '';
    if (quote) { if (c === quote && text[i - 1] !== '\\') quote = null; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === ')' || c === ']') depth++;
    else if (c === '[' && depth > 0) depth--;
    else if (c === '(') {
      if (depth > 0) { depth--; continue; }
      let j = i;
      while (j > 0 && isWord(text[j - 1])) j--;
      return { name: text.slice(j, i), open: i, arg };
    } else if (c === ',' && depth === 0) arg++;
  }
  return null;
}

/** How many arguments the call has that pos is an argument of, as far as they are written. */
function args(text: string, pos: number): number {
  let depth = 0;
  let n = 1;
  let quote: string | null = null;
  for (let i = pos; i < text.length; i++) {
    const c = text[i] ?? '';
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') { if (depth === 0) break; depth--; }
    else if (c === ',' && depth === 0) n++;
  }
  return n;
}

/** Whether the traversal that the cursor is in walks edges at that point, so a label there is an edge's. */
function onEdges(text: string, pos: number): boolean {
  const before = text.slice(0, pos);
  const steps = [...before.matchAll(/\.(\w+)\(/g)].map((m) => m[1]);
  for (let i = steps.length - 2; i >= 0; i--) { // the last is the step being typed in
    const s = steps[i] ?? '';
    if (['E', 'outE', 'inE', 'bothE', 'addE'].includes(s)) return true;
    if (['V', 'out', 'in', 'both', 'outV', 'inV', 'bothV', 'otherV', 'addV'].includes(s)) return false;
  }
  return false;
}

function rank(items: Suggestion[], typed: string): Suggestion[] {
  const t = typed.toLowerCase();
  const starts = items.filter((s) => s.text.toLowerCase().startsWith(t));
  const inside = t.length > 1 ? items.filter((s) => !s.text.toLowerCase().startsWith(t) && s.text.toLowerCase().includes(t)) : [];
  const seen = new Set<string>();
  return [...starts, ...inside].filter((s) => !seen.has(s.kind + s.text) && seen.add(s.kind + s.text)).slice(0, 50);
}

const word = (text: string, kind: Kind, detail = ''): Suggestion => ({ text, insert: text, caret: text.length, kind, detail, again: false });

function step(name: string, detail: string, kind: Kind = 'step'): Suggestion {
  if (NO_ARGS.has(name)) return { text: name, insert: `${name}()`, caret: name.length + 2, kind, detail, again: false };
  if (QUOTED.has(name)) return { text: name, insert: `${name}('')`, caret: name.length + 2, kind, detail, again: true };
  return { text: name, insert: `${name}()`, caret: name.length + 1, kind, detail, again: false };
}

function words(wants: Wants, vocab: Vocab, edges: boolean): Suggestion[] {
  const labels = (list: string[], detail: string) => list.map((l) => word(l, 'label', detail));
  switch (wants) {
    case 'vertexLabel': return labels(vocab.vertexLabels, 'vertex label');
    case 'edgeLabel': return labels(vocab.edgeLabels, 'edge label');
    case 'anyLabel': return edges
      ? [...labels(vocab.edgeLabels, 'edge label'), ...labels(vocab.vertexLabels, 'vertex label')]
      : [...labels(vocab.vertexLabels, 'vertex label'), ...labels(vocab.edgeLabels, 'edge label')];
    case 'key': return vocab.keys.map((k) => word(k, 'key', 'property key'));
  }
}

/** Inside quotes: the labels or keys that the step around them takes. */
function inQuotes(text: string, cursor: number, str: { start: number; quote: string }, vocab: Vocab): Completion | null {
  const call = enclosing(text, str.start - 1);
  const wants = call && (ARGS[call.name]?.[call.arg] ?? (ALL_ARGS.has(call.name) ? ARGS[call.name]?.[0] : undefined));
  if (!call || !wants) return null;
  // has(key, value) takes a key first, and has(label, key, value) a label and then a key.
  const three = call.name === 'has' && args(text, call.open + 1) >= 3;
  if (call.name === 'has' && call.arg === 1 && !three) return null;
  const end = text.indexOf(str.quote, cursor);
  const items = rank(words(three && call.arg === 0 ? 'anyLabel' : wants, vocab, onEdges(text, str.start)), text.slice(str.start, cursor));
  if (!items.length) return null;
  // A quote that is not closed yet gets closed, as an editor would.
  if (end === -1 || text.slice(cursor, end).includes('\n')) return { from: str.start, to: cursor, items: items.map((s) => ({ ...s, insert: s.insert + str.quote, caret: s.caret + 1 })) };
  return { from: str.start, to: end, items };
}

/** After a dot: the members of P, T and the like, the source's steps after g, and else every step. */
function afterDot(text: string, from: number): Suggestion[] {
  let o = from - 1;
  while (o > 0 && isWord(text[o - 1])) o--;
  const owner = text.slice(o, from - 1);
  const members = MEMBERS[owner];
  if (members) return members[1].map((m) => (members[0] === 'predicate' ? step(m, `${owner}.${m}(…)`, 'predicate') : word(m, 'token', `${owner}.${m}`)));
  if (owner === 'g' && text[o - 1] !== '.') return SOURCE.map((s) => step(s, STEPS[s] ?? `${s}(…)`, 'source'));
  return Object.entries(STEPS).map(([name, sig]) => step(name, sig));
}

const bare = () => BARE.flatMap(([kind, list]) => list.map((w) => (kind === 'predicate' ? step(w, `P.${w}(…)`, 'predicate') : word(w, kind, w === '__' ? 'anonymous traversal' : ''))));

/**
 * What to offer at cursor in text, or null for nothing. With explicit, as with
 * Ctrl+Space, it also offers before anything is typed.
 */
export function complete(text: string, cursor: number, vocab: Vocab, explicit = false): Completion | null {
  const str = inString(text, cursor);
  if (str) return inQuotes(text, cursor, str, vocab);
  let from = cursor;
  while (from > 0 && isWord(text[from - 1])) from--;
  const typed = text.slice(from, cursor);
  if (/^\d/.test(typed)) return null;
  let to = cursor;
  while (isWord(text[to])) to++;
  const dot = text[from - 1] === '.';
  if (!dot && !typed && !explicit) return null;
  const ranked = rank(dot ? afterDot(text, from) : enclosing(text, cursor) ? bare() : [word('g', 'source', 'the graph')], typed);
  // Nothing more to offer for a word typed out in full, that no other word starts with.
  const longer = ranked.filter((x) => x.text.toLowerCase().startsWith(typed.toLowerCase()));
  if (!ranked.length || (!explicit && longer.length === 1 && longer[0]?.text === typed)) return null;
  return { from, to, items: ranked };
}
