import { describe, expect, it } from 'vitest';
import { daysOfTheRun, withoutTheDays } from './run-days';

describe('the day of a run, read as a replay', () => {
  it('is read in UTC from the end of each scenario', () => {
    const facts = { run: { runs: [{ endedAt: '2026-12-19T23:30:00.000Z' }, { endedAt: '2026-12-20T00:10:00.000Z' }, {}] } };

    expect([...daysOfTheRun(facts)]).toEqual(['2026-12-19', '2026-12-20']);
  });

  it('masks that day wherever a text holds it, and leaves any other day as written', () => {
    const screens = { reviews: [{ postedAt: '2026-12-19', seeded: '2026-10-07' }], count: 2 };

    expect(withoutTheDays(screens, new Set(['2026-12-19']))).toEqual({ reviews: [{ postedAt: '<day of the run>', seeded: '2026-10-07' }], count: 2 });
  });
});
