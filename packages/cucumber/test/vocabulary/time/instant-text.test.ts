import { describe, expect, it } from 'vitest';
import { Instant } from '../../../src/vocabulary/time/instant';
import { INSTANT_PATTERN, instantNamed } from '../../../src/vocabulary/time/instant-text';

const SCENARIO_NOW = new Date('2026-12-05T10:00:00.000Z');

describe('an instant as a scenario writes it', () => {
  it('reads a duration ago or to come from the scenario now, its count in digits or in words', () => {
    expect(instantNamed('8 days ago', SCENARIO_NOW)?.toISOString()).toBe('2026-11-27T10:00:00.000Z');
    expect(instantNamed('in 2 hours', SCENARIO_NOW)?.toISOString()).toBe('2026-12-05T12:00:00.000Z');
    expect(instantNamed('an hour ago', SCENARIO_NOW)?.toISOString()).toBe('2026-12-05T09:00:00.000Z');
    expect(instantNamed('two weeks ago', SCENARIO_NOW)?.toISOString()).toBe('2026-11-21T10:00:00.000Z');
    expect(instantNamed('in 30 seconds', SCENARIO_NOW)?.toISOString()).toBe('2026-12-05T10:00:30.000Z');
  });

  it('reads now and just now as the scenario now, standing for the moment the When writes', () => {
    for (const written of ['now', 'just now']) {
      const instant = instantNamed(written, SCENARIO_NOW);

      expect(instant).toBeInstanceOf(Instant);
      expect(instant?.getTime()).toBe(SCENARIO_NOW.getTime());
      expect(instant).toMatchObject({ written, kind: 'now' });
    }
  });

  it('keeps the words written, for the messages that show it', () => {
    expect(instantNamed('8 days ago', SCENARIO_NOW)).toMatchObject({ written: '8 days ago', kind: 'relative' });
  });

  it('reads nothing else, so that a misspelt instant is never taken for another', () => {
    for (const text of ['8 dayz ago', '8 months ago', 'thirteen days ago', 'tomorrow', '2026-11-27', '8 days', 'in 8 days ago', 'right now', ' 8 days ago']) {
      expect(instantNamed(text, SCENARIO_NOW), text).toBeUndefined();
    }
  });

  it('gives a phrase the pattern of exactly what it reads', () => {
    const pattern = new RegExp(`^(?:${INSTANT_PATTERN})$`);

    expect(['8 days ago', 'in 2 hours', 'an hour ago', 'twelve weeks ago', 'now', 'just now'].every((text) => pattern.test(text))).toBe(true);
    expect(['8 dayz ago', '8 months ago', 'tomorrow', '8 days', 'right now'].some((text) => pattern.test(text))).toBe(false);
  });
});
