import { describe, expect, it } from 'vitest';
import { cellMatches } from '../../../src/vocabulary/table-cells/gherkin-cell';
import { ScenarioClock } from '../../../src/vocabulary/time/scenario-clock';
import { ScenarioTimeline } from '../../../src/vocabulary/time/scenario-timeline';
import { instantNamedBy, timestampCellMatches } from '../../../src/vocabulary/table-cells/timestamp-cell';

const scenarioNow = new Date('2026-10-21T10:00:00.000Z');
const actStartedAt = new Date('2026-10-21T10:00:04.000Z');
const readAt = new Date('2026-10-21T10:00:09.000Z');
const reference = { scenarioNow, actStartedAt };

describe('a timestamp cell — now', () => {
  it('matches an instant set between the start of the When and the reading', () => {
    expect(timestampCellMatches('now', new Date('2026-10-21T10:00:06.000Z'), reference, readAt)).toBe(true);
  });

  it('refuses an instant set before the When, by a Given', () => {
    expect(timestampCellMatches('now', new Date('2026-10-21T10:00:01.000Z'), reference, readAt)).toBe(false);
  });

  it('tolerates the second a column truncates', () => {
    expect(timestampCellMatches('now', new Date('2026-10-21T10:00:03.200Z'), reference, readAt)).toBe(true);
  });

  it('reads an ISO string as an instant', () => {
    expect(timestampCellMatches('now', '2026-10-21T10:00:06Z', reference, readAt)).toBe(true);
  });

  // A phrase writes "placed the order just now": a cell reads the same words, so the two share one grammar.
  it('reads just now as now', () => {
    expect(timestampCellMatches('just now', new Date('2026-10-21T10:00:06.000Z'), reference, readAt)).toBe(true);
    expect(timestampCellMatches('just now', new Date('2026-10-21T10:00:01.000Z'), reference, readAt)).toBe(false);
    expect(instantNamedBy('just now', scenarioNow)?.getTime()).toBe(scenarioNow.getTime());
  });

  it('starts from the scenario now when no When has started', () => {
    expect(timestampCellMatches('now', new Date('2026-10-21T10:00:01.000Z'), { scenarioNow }, readAt)).toBe(true);
  });
});

describe('a timestamp cell — a duration from the scenario clock', () => {
  it('matches "3 days ago" to the second', () => {
    expect(timestampCellMatches('3 days ago', new Date('2026-10-18T10:00:00.400Z'), reference, readAt)).toBe(true);
    expect(timestampCellMatches('3 days ago', new Date('2026-10-18T10:00:05.000Z'), reference, readAt)).toBe(false);
  });

  it('matches "in 2 hours" and "an hour ago" written in words', () => {
    expect(timestampCellMatches('in 2 hours', new Date('2026-10-21T12:00:00.000Z'), reference, readAt)).toBe(true);
    expect(timestampCellMatches('an hour ago', new Date('2026-10-21T09:00:00.000Z'), reference, readAt)).toBe(true);
  });
});

describe('a timestamp cell — when it does not apply', () => {
  it('leaves a cell that names no instant to the other rules', () => {
    expect(timestampCellMatches('2026-10-21', new Date('2026-10-21T10:00:00.000Z'), reference, readAt)).toBeUndefined();
  });

  it('leaves a value that is not a timestamp to the other rules: "now" in a text column is the word', () => {
    expect(timestampCellMatches('now', 'now', reference, readAt)).toBeUndefined();
    expect(cellMatches('now', 'now', reference)).toBe(true);
  });

  it('never reads a number as milliseconds: it may be a count', () => {
    expect(timestampCellMatches('now', Date.now(), reference, readAt)).toBeUndefined();
  });
});

// Written from the local clock of the machine, the text names the instant on this machine only: it passed before.
const withoutZone = (instant: Date): string => {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${instant.getFullYear()}-${two(instant.getMonth() + 1)}-${two(instant.getDate())} ${two(instant.getHours())}:${two(instant.getMinutes())}:${two(instant.getSeconds())}`;
};

describe('a timestamp cell — a date written without time zone', () => {
  it('matches no relative cell, since no instant can be told from it', () => {
    expect(timestampCellMatches('now', withoutZone(new Date('2026-10-21T10:00:06.000Z')), reference, readAt)).toBe(false);
    expect(timestampCellMatches('3 days ago', withoutZone(new Date('2026-10-18T10:00:00.000Z')), reference, readAt)).toBe(false);
    expect(timestampCellMatches('in 2 hours', withoutZone(new Date('2026-10-21T12:00:00.000Z')), reference, readAt)).toBe(false);
  });

  it('leaves a cell that writes the exact date to the comparison of texts', () => {
    expect(timestampCellMatches('2026-10-21 10:00:06', '2026-10-21 10:00:06', reference, readAt)).toBeUndefined();
    expect(cellMatches('2026-10-21 10:00:06', '2026-10-21 10:00:06', reference)).toBe(true);
  });

  it.each(['2026-10-21T10:00:06Z', '2026-10-21T10:00:06Z ', '2026-10-21 06:00:06 EDT', '2026-10-21 10:00:06 UTC', '2026-10-21 10:00:06 GMT', '2026-10-21T11:00:06+0100', '2026-10-21 10:00:06+00', '2026-10-21 12:00:06 +02', '2026-10-21T11:00:06+01'])(
    'reads %s, which names its zone, as the instant it names',
    (text) => {
      expect(timestampCellMatches('now', text, reference, readAt)).toBe(true);
    },
  );
});

describe('ScenarioTimeline', () => {
  it('keeps the start of the first When of the scenario, and forgets it at the next scenario', () => {
    const clock = new ScenarioClock();
    const timeline = new ScenarioTimeline();
    timeline.follow(clock);
    const first = {};
    const second = {};

    timeline.stepStarts(first, false, new Date('2026-10-21T10:00:00Z'));
    timeline.stepStarts(first, true, new Date('2026-10-21T10:00:04Z'));
    timeline.stepStarts(first, true, new Date('2026-10-21T10:00:05Z'));
    expect(timeline.reference().actStartedAt).toEqual(new Date('2026-10-21T10:00:04Z'));
    expect(timeline.reference().scenarioNow).toBe(clock.nowOf(first));

    timeline.stepStarts(second, false);
    expect(timeline.reference().actStartedAt).toBeUndefined();
  });
});

// A seed writes the instant a Then of the same scenario compares to.
describe('the instant a seed cell names', () => {
  it('reads now as the scenario now, set before the act', () => {
    expect(instantNamedBy('now', scenarioNow)).toEqual(scenarioNow);
  });

  it('reads a duration ago or ahead from the scenario now', () => {
    expect(instantNamedBy('3 days ago', scenarioNow)).toEqual(new Date('2026-10-18T10:00:00.000Z'));
    expect(instantNamedBy('in 2 hours', scenarioNow)).toEqual(new Date('2026-10-21T12:00:00.000Z'));
  });

  it('names no instant for any other cell', () => {
    expect(instantNamedBy('2026-10-21', scenarioNow)).toBeUndefined();
    expect(instantNamedBy('nowhere', scenarioNow)).toBeUndefined();
  });
});
