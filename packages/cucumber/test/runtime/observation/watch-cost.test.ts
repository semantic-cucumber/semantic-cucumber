import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { UNDECLARED_TABLES_NOTICE, WatchCost, formatWatchCost, type StateWatchCost } from '../../../src/runtime/observation/watch-cost';

const translate = createTranslator(CATALOGS.en, 'en');
const state = (name: string) => ({ name }) as never;

/** A clock that moves only when told, so a read lasts exactly what the test says. */
function steppedClock() {
  let now = 0;
  return { now: () => now, advance: (ms: number) => void (now += ms) };
}

describe('the cost of watching declared states', () => {
  it('adds the duration of every read to its state, over the whole run', async () => {
    const clock = steppedClock();
    const cost = new WatchCost(clock.now);

    await cost.time(state('db:orders'), async () => clock.advance(3));
    await cost.time(state('db:orders'), async () => clock.advance(4));
    await cost.time(state('db:stock'), async () => clock.advance(1));

    expect(cost.summary()).toEqual([
      { name: 'db:orders', ms: 7, written: false },
      { name: 'db:stock', ms: 1, written: false },
    ]);
  });

  it('counts a read that fails, and lets its error through', async () => {
    const clock = steppedClock();
    const cost = new WatchCost(clock.now);

    await expect(
      cost.time(state('db:orders'), async () => {
        clock.advance(5);
        throw new Error('connection lost');
      }),
    ).rejects.toThrow('connection lost');

    expect(cost.summary()[0]?.ms).toBe(5);
  });

  it('remembers that an act wrote a state', () => {
    const cost = new WatchCost();
    cost.written(state('db:orders'));

    expect(cost.summary()).toEqual([{ name: 'db:orders', ms: 0, written: true }]);
  });
});

describe('the notice on the cost of the watch', () => {
  const costs: StateWatchCost[] = [
    { name: 'db:audit.log', ms: 9000, written: false },
    { name: 'db:orders.orders', ms: 2000, written: true },
    { name: 'db:shop.country', ms: 1000, written: false },
  ];

  it('stays silent while the watch costs less than a tenth of the run', () => {
    expect(formatWatchCost(costs, 120_001, translate)).toBe('');
  });

  it('stays silent under a second, whatever its share of a short run', () => {
    expect(formatWatchCost([{ name: 'db:orders', ms: 900, written: true }], 1000, translate)).toBe('');
  });

  it('names the costliest states, and those no act wrote, with the way to leave them out', () => {
    const notice = formatWatchCost(costs, 60_000, translate);

    expect(notice).toContain('took 12.0 s, 20% of the run');
    expect(notice.indexOf('db:audit.log')).toBeLessThan(notice.indexOf('db:orders.orders'));
    expect(notice).toContain('Written by no When during this run: db:audit.log, db:shop.country');
    expect(notice).toContain('watchUnassertedWrites: false');
  });

  it('names no untouched state when every watched state was written', () => {
    const notice = formatWatchCost([{ name: 'db:orders', ms: 5000, written: true }], 10_000, translate);

    expect(notice).not.toContain('Written by no act');
  });
});

describe('the cost of watching the tables no view declares', () => {
  const costs: StateWatchCost[] = [
    { name: 'default:customer_addresses', ms: 4000, written: true },
    { name: 'default:flyway_schema_history', ms: 9000, written: false },
  ];

  it('names the costliest tables, those no act wrote, and how to ignore them or turn the watch off', () => {
    const notice = formatWatchCost(costs, 60_000, translate, UNDECLARED_TABLES_NOTICE);

    expect(notice).toContain('Watching the tables no view declares took 13.0 s, 22% of the run');
    expect(notice.indexOf('default:flyway_schema_history')).toBeLessThan(notice.indexOf('default:customer_addresses'));
    expect(notice).toContain('Written by no When during this run: default:flyway_schema_history');
    expect(notice).toContain('"watchUndeclared": { "ignore": [');
    expect(notice).toContain('"tables": false');
  });

  it('stays silent when the watch costs little', () => {
    expect(formatWatchCost([{ name: 'default:customer_addresses', ms: 500, written: true }], 60_000, translate, UNDECLARED_TABLES_NOTICE)).toBe('');
  });
});
