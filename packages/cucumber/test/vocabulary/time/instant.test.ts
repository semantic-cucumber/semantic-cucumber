import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { expectedRuleHeldBy, isExpectedRule, isMaskedField } from '@semantic-cucumber/system/internal';
import { Instant, InstantBound, isInstantExpectation } from '../../../src/vocabulary/time/instant';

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

  it('bears the mark by which system refuses it in a mock, with the words its refusal quotes, and stays a plain date to a driver', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');

    expect([isExpectedRule(instant), isExpectedRule(instant.orLater()), isExpectedRule(new Date(EIGHT_DAYS_AGO))]).toEqual([true, true, false]);
    expect(expectedRuleHeldBy({ order: { placedAt: instant.orLater() } })).toEqual({ written: '8 days ago or later', nature: 'an instant of the scenario', mockLimit: 'never within a second', verifiedInThen: 'the date', carriesWrittenValues: true });
    expect(Object.getOwnPropertySymbols(instant)).toEqual([]);
  });

  it('is masked under a sensitive name, as any date is', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');

    expect([isMaskedField({ password: instant }, 'password', instant), isMaskedField({ password: instant.orLater() }, 'password', instant.orLater())]).toEqual([true, true]);
  });

  it('is told from a date the author wrote, which stays a date compared as it is', () => {
    const instant = new Instant(EIGHT_DAYS_AGO, '8 days ago', 'relative');

    expect(isInstantExpectation(instant)).toBe(true);
    expect(isInstantExpectation(instant.orLater())).toBe(true);
    expect(isInstantExpectation(new Date(EIGHT_DAYS_AGO))).toBe(false);
    expect(isInstantExpectation({ written: '8 days ago' })).toBe(false);
  });
});
