import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PhaseRecorder, phasesOf } from '../../../src/entry-points/cli/run/run-progress';
import { RUN_STREAM_MARKERS } from '../../../src/support/run-stream';

const { plan: PLAN_MARKER, phase: PHASE_MARKER } = RUN_STREAM_MARKERS;
import { expectedDurations, median, readRunTimings, scenarioWeights, withRunRecorded, writeRunTimings, type RunTimings } from '../../../src/configuration/project/run-timings';

const none: RunTimings = { version: 1, stacks: {} };

describe('what a run is expected to take', () => {
  it('is the median of the last runs, so one abnormal run does not move it', () => {
    const timings = [60_000, 62_000, 600_000, 61_000, 59_000].reduce((kept, up) => withRunRecorded(kept, '', { up }), none);

    expect(expectedDurations(timings, '')).toEqual({ up: 61_000 });
  });

  it('keeps the last five runs only', () => {
    const timings = [1, 2, 3, 4, 5, 6, 7].reduce((kept, scenarios) => withRunRecorded(kept, '', { scenarios }), none);

    expect(timings.stacks['']?.scenarios).toEqual([3, 4, 5, 6, 7]);
  });

  it('is kept per stack: a Postgres stack does not start as fast as a MySQL one', () => {
    const timings = withRunRecorded(withRunRecorded(none, 'postgres', { up: 90_000 }), 'mysql', { up: 30_000 });

    expect(expectedDurations(timings, 'postgres')).toEqual({ up: 90_000 });
    expect(expectedDurations(timings, 'mysql')).toEqual({ up: 30_000 });
  });

  it('has no estimate for a phase, or a stack, without history', () => {
    expect(expectedDurations(none, '')).toEqual({});
    expect(median([])).toBeUndefined();
    expect(median([1, 4])).toBe(3);
  });

  it('survives in the reports, and an unreadable file counts as no history', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'timings-')), '.run-timings.json');
    expect(readRunTimings(file)).toEqual(none);

    writeRunTimings(file, withRunRecorded(none, '', { up: 1000 }));
    expect(expectedDurations(readRunTimings(file), '')).toEqual({ up: 1000 });

    fs.writeFileSync(file, 'not json');
    expect(readRunTimings(file)).toEqual(none);
  });
});

describe('the weight of each scenario of a run', () => {
  const previous = [
    { scenario: 'An order is placed', durationMs: 4000 },
    { scenario: 'A cart is read', durationMs: 1000 },
    { scenario: 'A stock is low', durationMs: 2000 },
  ];

  it('is what it took last time, a new one taking the median of the others', () => {
    const weights = scenarioWeights(previous, ['An order is placed', 'A brand new case']);

    expect(weights.weights).toEqual({ 'An order is placed': 4000, 'A brand new case': 2000 });
    expect(weights.expectedMs).toBe(6000);
  });

  it('counts each case of an outline, which share their name', () => {
    expect(scenarioWeights(previous, ['A cart is read', 'A cart is read', 'A cart is read']).expectedMs).toBe(3000);
  });

  it('is unknown on a first run', () => {
    expect(scenarioWeights([], ['An order is placed'])).toEqual({ weights: {} });
  });
});

describe('the phases of a run', () => {
  it('has a start only with something to raise, a teardown only with something to stop', () => {
    expect(phasesOf(undefined)).toEqual(['scenarios']);
    expect(phasesOf({ up: 'docker compose up -d', down: 'docker compose down' })).toEqual(['up', 'scenarios', 'down']);
    expect(phasesOf({ start: 'npm start', health: 'http://localhost:4300' })).toEqual(['up', 'scenarios', 'down']);
    expect(phasesOf({ health: 'http://localhost:4300' })).toEqual(['up', 'scenarios']);
  });

  it('announces each phase to the page and measures it for the next runs', () => {
    let clock = 0;
    const lines: string[] = [];
    const phases = new PhaseRecorder((line) => lines.push(line), () => clock);

    phases.plan({ phases: ['up', 'scenarios'], expected: {} });
    phases.begin({ phase: 'up' });
    clock = 90_000;
    phases.begin({ phase: 'scenarios', total: 2, weights: {} });
    clock = 100_000;
    phases.end();

    expect(phases.durations()).toEqual({ up: 90_000, scenarios: 10_000 });
    expect(lines[0]).toBe(`${PLAN_MARKER}{"phases":["up","scenarios"],"expected":{},"at":0}`);
    expect(lines.slice(1).map((line) => line.startsWith(PHASE_MARKER))).toEqual([true, true]);
  });

  // A page that joins the run late gets every event at once: it counts the time from when they happened.
  it('stamps the plan and each phase with when it happened', () => {
    let clock = 1_000;
    const lines: string[] = [];
    const phases = new PhaseRecorder((line) => lines.push(line), () => clock);

    phases.plan({ phases: ['up', 'scenarios'], expected: {} });
    clock = 91_000;
    phases.begin({ phase: 'scenarios', total: 2, weights: {} });

    expect(JSON.parse(lines[0]!.slice(PLAN_MARKER.length)).at).toBe(1_000);
    expect(JSON.parse(lines[1]!.slice(PHASE_MARKER.length)).at).toBe(91_000);
  });

  it('keeps a phase unmeasured while it has not ended', () => {
    const phases = new PhaseRecorder(() => undefined, () => 0);

    phases.begin({ phase: 'up' });

    expect(phases.durations()).toEqual({});
  });
});
