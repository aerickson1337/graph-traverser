import { test } from 'vitest';
import assert from 'node:assert/strict';
import { fromText, toText } from '../../web/src/lib/parse.ts';
import { elementJSON, show } from '../../web/src/lib/value.ts';
import type { Value } from '../../web/src/model/types.ts';

const list = (...v: Value[]): Value => ({ t: 'list', v });
const s = (v: string): Value => ({ t: 'string', v });
const int = (v: number | string): Value => ({ t: 'int', v: String(v) });
const long = (v: number | string): Value => ({ t: 'long', v: String(v) });

test('editing a list keeps the types of its items', () => {
  const old = list(long(1), long(2));
  assert.equal(toText(old), '[1,2]');
  assert.deepEqual(fromText('list', '[1,3,2]', old), list(long(1), long(3), long(2)));
  assert.deepEqual(fromText('list', '[1,"x"]', old), list(long(1), s('x')));
  const doubles = list({ t: 'double', v: '3' });
  assert.deepEqual(fromText('list', '[3,4]', doubles), list({ t: 'double', v: '3' }, { t: 'double', v: '4' }));
});

test('digits in a list of strings stay strings', () => {
  assert.deepEqual(fromText('list', '["1","2"]', list(s('1'))), list(s('1'), s('2')));
});

test('new lists get sensible types', () => {
  assert.deepEqual(fromText('list', '["a",1,1.5,true,3000000000]'), list(s('a'), int(1), { t: 'double', v: '1.5' }, { t: 'bool', v: 'true' }, long(3000000000)));
});

test('a long beyond JavaScript precision survives', () => {
  const big = long('9223372036854775807');
  assert.deepEqual(fromText('list', toText(list(big)), list(big)), list(big));
  assert.deepEqual(fromText('long', '9223372036854775807'), big);
  assert.throws(() => fromText('long', '9223372036854775808'), /Too large/);
  assert.throws(() => fromText('list', '[9223372036854775807]'), /too large/);
});

test('maps keep key and value types', () => {
  const old: Value = { t: 'map', v: [[int(1), long(5)], [s('a'), s('b')]] };
  assert.deepEqual(fromText('map', '{"1":6,"a":"c","n":null}'.replace(',"n":null', ''), old), { t: 'map', v: [[int(1), long(6)], [s('a'), s('c')]] });
});

test('wrong input is refused', () => {
  for (const [t, text] of [['int', ''], ['int', '1.5'], ['int', '2147483648'], ['byte', '128'], ['bool', 'yes'], ['double', '1,5'],
    ['date', 'soon'], ['date', '2026-13-45'], ['uuid', 'x'], ['list', '{}'], ['list', 'a'], ['map', '[]'], ['set', '[1,1]']] as const) {
    assert.throws(() => fromText(t, text), Error, `${t} ${text}`);
  }
});

test('dates without a zone are UTC', () => {
  assert.equal(fromText('date', '2026-01-31').v, '2026-01-31T00:00:00.000Z');
  assert.equal(fromText('date', '2026-01-31T09:30').v, '2026-01-31T09:30:00.000Z');
  assert.equal(fromText('date', '2026-01-31T09:30:00+02:00').v, '2026-01-31T07:30:00.000Z');
});

test('show reads well', () => {
  assert.equal(show(list(s('a'), int(1))), '[a, 1]');
});

test('an element as JSON', () => {
  const p = (key: string, t: 'int' | 'string', v: string) => ({ key, value: { t, v } });
  assert.deepEqual(elementJSON({ id: { t: 'long', v: '9007199254740993' }, label: 'person', props: [p('age', 'int', '41'), p('nick', 'string', 'a'), p('nick', 'string', 'b')] }),
    { id: '9007199254740993', label: 'person', properties: { age: 41, nick: ['a', 'b'] } });
  assert.deepEqual(elementJSON({ id: { t: 'int', v: '1' }, label: 'knows', out: { t: 'int', v: '2' }, in: { t: 'string', v: 'x' }, props: [] }),
    { id: 1, label: 'knows', out: 2, in: 'x', properties: {} });
});

test('null inside a list or map stays null', () => {
  const old = list(int(1), { t: 'null', v: null });
  assert.deepEqual(fromText('list', toText(old), old), old);
  assert.deepEqual(fromText('map', '{"a":null}'), { t: 'map', v: [[s('a'), { t: 'null', v: null }]] });
});

test('a number that its type cannot hold, and bytes that are not Base64, are refused before they are sent', () => {
  assert.throws(() => fromText('float', '3.5e38'), /Too large for float. Try double/);
  assert.throws(() => fromText('double', '1e400'), /Too large for double. Try bigdecimal/);
  assert.deepEqual(fromText('float', '3.4e38'), { t: 'float', v: '3.4e38' });
  assert.deepEqual(fromText('double', 'Infinity'), { t: 'double', v: 'Infinity' });
  assert.throws(() => fromText('bytes', 'hello'), /Base64/);
  assert.deepEqual(fromText('bytes', 'aGVsbG8='), { t: 'bytes', v: 'aGVsbG8=' });
});
