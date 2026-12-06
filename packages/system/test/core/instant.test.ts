import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { Instant, InstantBound, isInstantExpectation } from '../../src/core/instant';

const EIGHT_DAYS_AGO = Date.parse('2026-11-27T10:00:00.000Z');

describe('an instant a scenario names', () => {
  it('is the Date of its moment, so that a driver writes it as any date', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');

    expect(instant).toBeInstanceOf(Date);
    expect(instant.getTime()).toBe(EIGHT_DAYS_AGO);
    expect(JSON.stringify({ placedAt: instant })).toBe('{"placedAt":"2026-11-27T10:00:00.000Z"}');
  });

  it('keeps the words it was written with, and whether it stands for now', () => {
    expect(new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative')).toMatchObject({ written: '8 days ago', kind: 'relative' });
    expect(new Instant(EIGHT_DAYS_AGO, 'just now', 'now')).toMatchObject({ written: 'just now', kind: 'now' });
  });

  it('gives the bound of the instants from it on, or up to it', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');

    expect(instant.orLater()).toEqual(new InstantBound(instant, 'later'));
    expect(instant.orEarlier()).toEqual(new InstantBound(instant, 'earlier'));
    expect(instant.orLater().written).toBe('8 days ago or later');
    expect(instant.orEarlier().written).toBe('8 days ago or earlier');
  });

  it('describes itself by its words, beside the date when it is not now', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');
    const justNow = new Instant(EIGHT_DAYS_AGO, 'just now', 'now');

    expect([instant.description, instant.orLater().description]).toEqual(['8 days ago (2026-11-27T10:00:00.000Z)', '8 days ago or later (2026-11-27T10:00:00.000Z)']);
    expect([justNow.description, justNow.orEarlier().description]).toEqual(['just now', 'just now or earlier']);
    expect(inspect({ placedAt: instant.orLater() })).toBe('{ placedAt: 8 days ago or later (2026-11-27T10:00:00.000Z) }');
  });

  it('is told from a date the author wrote, which stays a date compared as it is', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');

    expect(isInstantExpectation(instant)).toBe(true);
    expect(isInstantExpectation(instant.orLater())).toBe(true);
    expect(isInstantExpectation(new Date(EIGHT_DAYS_AGO))).toBe(false);
    expect(isInstantExpectation({ written: '8 days ago' })).toBe(false);
  });
});
