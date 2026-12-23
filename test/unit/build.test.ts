// The view builder's lists, as Gremlin and back.
import { describe, expect, it } from 'vitest';
import { byLength, inWords, labelIn, nameFor, readStart, readWalk, startText, toggled, walkText } from '../../web/src/model/build.ts';

describe('what a view starts from', () => {
  it('is the same after a round trip', () => {
    for (const from of [
      { kind: 'V', label: 'order' }, { kind: 'E', label: 'placed' }, { kind: 'V', label: "it's", key: 'a\\b', value: "O'Neil \\ $x" },
      { kind: 'V', label: 'order', key: 'total', value: 12.5 }, { kind: 'E', label: 'placed', key: 'late', value: false }, { kind: 'V', label: 'x', key: 'n', value: -3 },
    ] as const) expect(readStart(startText(from))).toEqual(from);
  });
  it('is read however people write it', () => {
    expect(readStart(' g.V().hasLabel("order") ')).toEqual({ kind: 'V', label: 'order' });
    expect(readStart("g.V().hasLabel('airport').has('country','NZ')")).toEqual({ kind: 'V', label: 'airport', key: 'country', value: 'NZ' });
  });
  it('stays Gremlin when the lists cannot say it', () => {
    for (const text of ['', 'g.V()', "g.V().hasLabel('a', 'b')", "g.V().hasLabel('a').limit(3)", "g.V().has('a', 'b', gt(3))", "g.V().hasLabel('a\\n')", 'g.V().hasLabel("a$b")', "g.V().hasLabel('a')\ng.V().hasLabel('b')", "g.V().has('a', 'n', 3L)"]) expect(readStart(text)).toBeNull();
    expect(labelIn("g.E().hasLabel('sent').limit(3)")).toEqual({ kind: 'E', label: 'sent' });
    expect(labelIn('g.V().both()')).toBeNull();
  });
  it('has no value while none is typed', () => {
    expect(startText({ kind: 'V', label: 'order', key: 'total', value: '' })).toBe("g.V().hasLabel('order')");
    expect(startText({ kind: 'V', label: 'order', key: 'total', value: 0 })).toBe("g.V().has('order', 'total', 0)");
  });
});

describe('the edges to walk', () => {
  it('are all, none or some', () => {
    for (const walk of ['all', [], ['placed'], ['placed', "it's"]] as const) expect(readWalk(walkText(walk as 'all' | string[]))).toEqual(walk);
    for (const text of ["out('placed')", 'both().both()', "both('a').limit(2)", 'both(x)']) expect(readWalk(text)).toBeNull();
  });
});

describe('ranges', () => {
  it('go from short to long, each once', () => {
    expect(byLength(['1y', '7d', '90m', '1h', '7d', '2w'])).toEqual(['1h', '90m', '7d', '2w', '1y']);
    expect(toggled(['1d', '7d'], '12h')).toEqual(['12h', '1d', '7d']);
    expect(toggled(['1d', '7d'], '1d')).toEqual(['7d']);
  });
  it('have words', () => { expect([inWords('1h'), inWords('30m'), inWords('2y')]).toEqual(['1 hour', '30 minutes', '2 years']); });
});

it('a view gets a name that is not taken', () => {
  expect(nameFor({ kind: 'V', label: 'order' }, true, [])).toBe('Recent order');
  expect(nameFor({ kind: 'V', label: 'order' }, false, ['order', 'order 2'])).toBe('order 3');
  expect(nameFor({ kind: 'V', label: 'order', key: 'total', value: 3 }, false, [])).toBe('order, total 3');
  expect(nameFor(null, true, [])).toBe('');
});
