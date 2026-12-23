import { expect, test } from 'vitest';
import { timesIn } from '../../web/src/model/times.ts';
import type { Value } from '../../web/src/model/types.ts';

const map = (o: Record<string, [string, string]>, listed = true): Value => ({ t: 'map',
  v: Object.entries(o).map(([k, [t, v]]) => [{ t: 'string', v: k }, listed ? { t: 'list', v: [{ t, v }] } : { t, v }]) }) as Value;

test('finds dates, dates as text, and times since 1970 in seconds and milliseconds', () => {
  const one = { ms: ['long', '1782125520000'], s: ['int', '1782125520'], day: ['date', '2026-06-22T10:52:00Z'], text: ['string', '2026-06-22'],
    price: ['double', '12.5'], people: ['long', '9000000'], phone: ['string', '1782125520'], id: ['long', '99999999999999'] } satisfies Record<string, [string, string]>;
  for (const listed of [true, false]) {
    expect(timesIn([map(one, listed)]).map((x) => `${x.key}: ${x.how} ${x.at.toISOString().slice(0, 10)}`)).toEqual([
      'day: date 2026-06-22', 'text: text 2026-06-22', 'ms: milliseconds since 1970 2026-06-22', 's: seconds since 1970 2026-06-22']);
  }
});

test('leaves out a number that is only sometimes a possible time, and a mix of forms', () => {
  expect(timesIn([map({ n: ['long', '1782125520'], x: ['long', '1782125520'], y: ['long', '1782125520'] }), map({ n: ['long', '12'], x: ['long', '1782125520000'] }), map({ n: ['long', '1782125520'] })]).map((x) => x.key)).toEqual(['y']);
});
