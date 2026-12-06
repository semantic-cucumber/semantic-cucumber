import { describe, expect, it } from 'vitest';
import { instantExpectationMet } from '../../../src/vocabulary/time/instant-match';
import { instantNamed } from '../../../src/vocabulary/time/instant-text';

const scenarioNow = new Date('2026-12-05T10:00:00.000Z');
const actStartedAt = new Date('2026-12-05T10:00:04.000Z');
const readAt = new Date('2026-12-05T10:00:09.000Z');
const reference = { scenarioNow, actStartedAt };
const named = (text: string) => instantNamed(text, scenarioNow)!;
const met = (expected: Parameters<typeof instantExpectationMet>[0], actual: unknown): boolean => instantExpectationMet(expected, actual, reference, readAt);

describe('an instant expected where a date was read', () => {
  it('is met within a second, a column often keeping whole seconds only', () => {
    expect(met(named('8 days ago'), new Date('2026-11-27T10:00:00.900Z'))).toBe(true);
    expect(met(named('8 days ago'), new Date('2026-11-27T09:59:59.100Z'))).toBe(true);
    expect(met(named('8 days ago'), new Date('2026-11-27T10:00:02.000Z'))).toBe(false);
  });

  it('reads a text that names its zone as the instant it names', () => {
    expect(met(named('8 days ago'), '2026-11-27T10:00:00Z')).toBe(true);
    expect(met(named('8 days ago'), '2026-11-27T11:00:00+01:00')).toBe(true);
    expect(met(named('8 days ago'), '2026-11-27T11:00:00+01')).toBe(true);
  });

  it('is never met by a date without its zone, nor by what is no date', () => {
    expect(met(named('8 days ago'), '2026-11-27 10:00:00')).toBe(false);
    expect(met(named('8 days ago'), '2026-11-27')).toBe(false);
    expect(met(named('8 days ago'), Date.parse('2026-11-27T10:00:00Z'))).toBe(false);
    expect(met(named('8 days ago'), undefined)).toBe(false);
  });
});

describe('now expected where a date was read', () => {
  it('is met by a date the application wrote between the start of the When and the reading', () => {
    expect(met(named('now'), new Date('2026-12-05T10:00:06.000Z'))).toBe(true);
    expect(met(named('just now'), new Date('2026-12-05T10:00:03.200Z'))).toBe(true);
    expect(met(named('now'), new Date('2026-12-05T10:00:01.000Z'))).toBe(false);
    expect(met(named('now'), new Date('2026-12-05T10:00:11.000Z'))).toBe(false);
  });

  it('starts from the scenario now when no When has started', () => {
    expect(instantExpectationMet(named('now'), new Date('2026-12-05T10:00:01.000Z'), { scenarioNow }, readAt)).toBe(true);
  });
});

describe('a bound expected where a date was read', () => {
  it('is met from the instant on, or up to it, with the margin of a second', () => {
    expect(met(named('8 days ago').orLater(), new Date('2026-12-01T00:00:00.000Z'))).toBe(true);
    expect(met(named('8 days ago').orLater(), new Date('2026-11-27T09:59:59.500Z'))).toBe(true);
    expect(met(named('8 days ago').orLater(), new Date('2026-11-26T10:00:00.000Z'))).toBe(false);
    expect(met(named('in 2 hours').orEarlier(), new Date('2026-12-05T11:00:00.000Z'))).toBe(true);
    expect(met(named('in 2 hours').orEarlier(), new Date('2026-12-05T13:00:00.000Z'))).toBe(false);
  });

  it('takes from now the start of the When for later, and the reading for earlier', () => {
    expect(met(named('now').orLater(), new Date('2026-12-06T00:00:00.000Z'))).toBe(true);
    expect(met(named('now').orLater(), new Date('2026-12-05T10:00:01.000Z'))).toBe(false);
    expect(met(named('now').orEarlier(), new Date('2026-12-01T00:00:00.000Z'))).toBe(true);
    expect(met(named('now').orEarlier(), new Date('2026-12-05T10:00:11.000Z'))).toBe(false);
  });

  it('reads a text that names its zone, and never a date without it', () => {
    expect(met(named('8 days ago').orLater(), '2026-12-01T00:00:00Z')).toBe(true);
    expect(met(named('8 days ago').orLater(), '2026-12-01 00:00:00')).toBe(false);
  });
});
