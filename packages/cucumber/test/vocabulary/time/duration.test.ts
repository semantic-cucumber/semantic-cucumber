import { ParameterType, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { describe, expect, it } from 'vitest';
import { Instant } from '../../../src/vocabulary/time/instant';
import { parseDuration } from '../../../src/vocabulary/time/duration';
import { ScenarioClock } from '../../../src/vocabulary/time/scenario-clock';
import { builtInSlotTypes } from '../../../src/vocabulary/slots/built-in-slot-types';
import { chainedSlotTypes, cucumberSlotTypes } from '../../../src/vocabulary/slots/slot-types';

describe('parseDuration', () => {
  it('reads a whole number of seconds, minutes, hours, days or weeks, singular or plural', () => {
    expect(parseDuration('1 hour').milliseconds).toBe(3_600_000);
    expect(parseDuration('8 days').milliseconds).toBe(8 * 86_400_000);
    expect(parseDuration('2 weeks').milliseconds).toBe(14 * 86_400_000);
    expect(parseDuration('30 seconds').milliseconds).toBe(30_000);
  });

  it('reads a count written in words, from "a" to "twelve"', () => {
    expect(parseDuration('an hour').milliseconds).toBe(3_600_000);
    expect(parseDuration('a day').milliseconds).toBe(86_400_000);
    expect(parseDuration('one week').milliseconds).toBe(7 * 86_400_000);
    expect(parseDuration('two weeks').milliseconds).toBe(14 * 86_400_000);
    expect(parseDuration('twelve hours').milliseconds).toBe(12 * 3_600_000);
  });

  it('refuses what is not one, saying the form it expects', () => {
    expect(() => parseDuration('a while')).toThrow('"a while" is not a duration: write a count (8, or a word from "a" to "twelve")');
    expect(() => parseDuration('thirteen days')).toThrow('is not a duration');
  });
});

describe('ScenarioClock', () => {
  // Two steps a few milliseconds apart must give the same bound: "exactly 7 days" stays exact.
  it('fixes one now per scenario, at its first step', async () => {
    const clock = new ScenarioClock();
    const world = {};
    clock.stamp(world);
    const first = clock.nowOf(world);
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect(clock.nowOf(world)).toBe(first);
    expect(clock.nowOf({})).not.toBe(first);
  });
});

describe('builtInSlotTypes — duration', () => {
  // A length, not a moment: a date is an {instant}.
  it('resolves {duration} to its length, whatever the scenario', () => {
    const duration = builtInSlotTypes(new ScenarioClock()).get('duration')?.resolve('1 day', {});

    expect(duration).toEqual({ milliseconds: 86_400_000 });
  });

  it('matches only the closed form', () => {
    const pattern = new RegExp(`^${builtInSlotTypes(new ScenarioClock()).get('duration')?.regexps[0]}$`);

    expect(['8 days', '1 hour', '12 weeks', 'an hour', 'a day', 'two weeks', 'eight days'].every((text) => pattern.test(text))).toBe(true);
    expect(['8 months', 'thirteen days', '8days', 'some days', '1.5 hours'].some((text) => pattern.test(text))).toBe(false);
  });

  // Additive: a suite that already declared a `duration` type keeps it.
  it('gives way to a duration type the suite declared', () => {
    const registry = new ParameterTypeRegistry();
    registry.defineParameterType(new ParameterType('duration', /\d+h/, null, (text: string) => `suite:${text}`, true, false));
    const catalog = chainedSlotTypes(cucumberSlotTypes(registry), builtInSlotTypes(new ScenarioClock()));

    expect(catalog.get('duration')?.resolve('3h', {})).toBe('suite:3h');
    expect(catalog.get('duration')?.origin).toBe('declared by defineParameterType');
  });
});

describe('builtInSlotTypes — instant', () => {
  it('resolves {instant} to the instant it names, from the scenario’s now', () => {
    const clock = new ScenarioClock();
    const world = {};
    clock.stamp(world);
    const instant = builtInSlotTypes(clock).get('instant')?.resolve('1 day ago', world);

    expect(instant).toBeInstanceOf(Instant);
    expect(clock.nowOf(world).getTime() - (instant as Instant).getTime()).toBe(86_400_000);
    expect(builtInSlotTypes(clock).get('instant')?.resolve('just now', world)).toMatchObject({ kind: 'now', written: 'just now' });
  });

  it('matches the grammar of a cell, and nothing else', () => {
    const pattern = new RegExp(`^(?:${builtInSlotTypes(new ScenarioClock()).get('instant')?.regexps.join('|')})$`);

    expect(['8 days ago', 'in 2 hours', 'now', 'just now'].every((text) => pattern.test(text))).toBe(true);
    expect(['8 dayz ago', '8 days', 'tomorrow'].some((text) => pattern.test(text))).toBe(false);
  });
});

describe('builtInSlotTypes — scope and resource', () => {
  it('read a quoted string, and give it without its quotes', () => {
    const types = builtInSlotTypes(new ScenarioClock());
    const pattern = new RegExp(`^(?:${types.get('scope')?.regexps.join('|')})$`);

    expect(pattern.test('"order-1"') && pattern.test("'order-1'")).toBe(true);
    expect(pattern.test('order-1')).toBe(false);
    expect(types.get('scope')?.resolve('"order-1"', {})).toBe('order-1');
    expect(types.get('resource')?.resolve("'it\\'s'", {})).toBe("it's");
  });
});
