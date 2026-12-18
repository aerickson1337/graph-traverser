import assert from 'node:assert/strict';
import { test } from 'vitest';
import { complete } from '../../web/src/dock/complete.ts';

const vocab = { vertexLabels: ['person', 'team', 'software'], edgeLabels: ['knows', 'member_of', 'created'], keys: ['name', 'age', 'since'] };

/** Completes where | is, and gives the texts offered. */
const offered = (query: string, explicit = false) => {
  const at = query.indexOf('|');
  return complete(query.replace('|', ''), at, vocab, explicit)?.items.map((s) => s.text) ?? [];
};

/** Takes the first suggestion: the query after it, with | at the cursor. */
const take = (query: string, pick = 0) => {
  const at = query.indexOf('|');
  const text = query.replace('|', '');
  const c = complete(text, at, vocab);
  const s = c?.items[pick];
  assert.ok(c && s, `nothing offered at ${query}`);
  const out = text.slice(0, c.from) + s.insert + text.slice(c.to);
  return `${out.slice(0, c.from + s.caret)}|${out.slice(c.from + s.caret)}`;
};

test('after g. come the source steps, after another dot every step', () => {
  assert.deepEqual(offered('g.|').slice(0, 3), ['V', 'E', 'addV']);
  assert.ok(offered('g.V().|').includes('hasLabel'));
  assert.ok(!offered('g.V().|').includes('withStrategies'));
});

test('what was typed narrows them, starting with it first', () => {
  assert.deepEqual(offered('g.V().hasL|'), ['hasLabel']);
  assert.deepEqual(offered('g.V().val|'), ['value', 'valueMap', 'values', 'hasValue']);
});

test('a step that takes a label opens its quotes, and offers the labels in them', () => {
  assert.equal(take('g.V().hasL|'), "g.V().hasLabel('|')");
  assert.deepEqual(offered("g.V().hasLabel('|')"), ['person', 'team', 'software', 'knows', 'member_of', 'created']);
  assert.equal(take("g.V().hasLabel('te|')"), "g.V().hasLabel('team|')");
});

test('a step without arguments puts the cursor after its parentheses', () => {
  assert.equal(take('g.V().cou|'), 'g.V().count()|');
  assert.equal(take('g.V().lim|'), 'g.V().limit(|)');
});

test('edges get edge labels, and a label on edges is an edge label first', () => {
  assert.deepEqual(offered("g.V().out('|')"), ['knows', 'member_of', 'created']);
  assert.deepEqual(offered("g.E().hasLabel('|')").slice(0, 3), ['knows', 'member_of', 'created']);
  assert.deepEqual(offered("g.V().outE().hasLabel('k|')"), ['knows']);
  assert.deepEqual(offered("g.addV('|')"), ['person', 'team', 'software']);
});

test('property keys where steps take keys, and in every argument of those that take many', () => {
  assert.deepEqual(offered("g.V().has('|')"), ['name', 'age', 'since']);
  assert.deepEqual(offered("g.V().values('name', 'a|')"), ['age']);
  assert.deepEqual(offered("g.V().has('person', '|', 'Ada')"), ['name', 'age', 'since']);
  assert.deepEqual(offered("g.V().has('|', 'name', 'Ada')").slice(0, 3), ['person', 'team', 'software']);
  assert.deepEqual(offered("g.V().order().by('|')"), ['name', 'age', 'since']);
});

test('nothing for a string that is no label or key, nor in a number', () => {
  assert.deepEqual(offered("g.V().has('name', '|')"), []);
  assert.deepEqual(offered("g.inject('|')"), []);
  assert.deepEqual(offered('g.V().limit(1|)'), []);
});

test('members of P, T and the rest, and the bare words inside a call', () => {
  assert.deepEqual(offered('P.wi|'), ['within', 'without']);
  assert.deepEqual(offered('T.|'), ['id', 'label', 'key', 'value']);
  assert.deepEqual(offered("g.V().has('age', gt|)"), ['gt', 'gte']);
  assert.ok(offered('g.V().where(|)', true).includes('__'));
});

test('quiet until something is typed, unless asked', () => {
  assert.deepEqual(offered('|'), []);
  assert.deepEqual(offered('|', true), ['g']);
  assert.deepEqual(offered('g.V().count|'), [], 'a word typed out in full');
});

test('the typed part is replaced, up to the end of the word or the quote', () => {
  const at = "g.V().hasLabel('pe')".indexOf('pe') + 1;
  const c = complete("g.V().hasLabel('pe')", at, vocab);
  assert.deepEqual(c && [c.from, c.to], [16, 18]);
  const w = complete('g.V().hasLabxx()', 'g.V().has'.length, vocab);
  assert.deepEqual(w && [w.from, w.to], [6, 14]);
});

test('a quote typed by hand is closed by the suggestion taken', () => {
  assert.equal(take("g.V().has('na|"), "g.V().has('name'|");
  assert.equal(take("g.V().has('na|')"), "g.V().has('name|')");
});

test('quotes inside a string, and parentheses inside arguments, do not confuse it', () => {
  assert.deepEqual(offered("g.V().has('name', 'it\\'s').values('|')"), ['name', 'age', 'since']);
  assert.deepEqual(offered("g.V().has('name', 'it\\'s, (')|"), []);
  assert.deepEqual(offered("g.V().where(out('knows')).values('a|')"), ['age']);
  assert.deepEqual(offered("g.V().has('name', within('a', 'b')).has('|')"), ['name', 'age', 'since']);
});
