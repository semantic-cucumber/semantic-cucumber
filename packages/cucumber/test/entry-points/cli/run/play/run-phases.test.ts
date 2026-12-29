import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readRunTimings } from '../../../../../src/configuration/project/run-timings';
import { RUN_TIMINGS_FILE } from '../../../../../src/configuration/project/reports-layout';
import { RunPhases } from '../../../../../src/entry-points/cli/run/play/run-phases';

const ENVIRONMENT = { up: 'docker compose up', down: 'docker compose down' };

describe('the phases of a run and the durations kept for the next ones', () => {
  let reports: string;
  beforeEach(() => {
    reports = fs.mkdtempSync(path.join(os.tmpdir(), 'run-phases-'));
  });
  afterEach(() => fs.rmSync(reports, { recursive: true, force: true }));

  const phasesOf = (partial: boolean, live: (line: string) => void = () => undefined) =>
    new RunPhases({ env: ENVIRONMENT, reports, stackName: 'mysql', partial }, live);
  const recorded = () => readRunTimings(path.join(reports, RUN_TIMINGS_FILE)).stacks['mysql'];

  it('keeps how long each phase took once the whole suite was played', () => {
    const phases = phasesOf(false);

    phases.upBegins();
    phases.scenariosBegin(['A scenario'], []);
    phases.scenariosEnd();
    phases.downBegins({ environmentKept: false });
    phases.downEnds();

    expect(Object.keys(recorded() ?? {}).sort()).toEqual(['down', 'scenarios', 'up']);
  });

  it('ends the run all the same when the durations cannot be kept', () => {
    fs.mkdirSync(path.join(reports, RUN_TIMINGS_FILE));
    const phases = phasesOf(false);

    phases.scenariosBegin(['A scenario'], []);
    phases.scenariosEnd();

    expect(() => phases.downEnds()).not.toThrow();
  });

  it('keeps nothing when the scenarios were never played', () => {
    const phases = phasesOf(false);

    phases.upBegins();
    phases.downBegins({ environmentKept: false });
    phases.downEnds();

    expect(fs.existsSync(path.join(reports, RUN_TIMINGS_FILE))).toBe(false);
  });

  it('keeps nothing for a run that played part of the suite', () => {
    const phases = phasesOf(true);

    phases.scenariosBegin(['A scenario'], []);
    phases.scenariosEnd();
    phases.downBegins({ environmentKept: false });
    phases.downEnds();

    expect(fs.existsSync(path.join(reports, RUN_TIMINGS_FILE))).toBe(false);
  });

  it('measures no teardown when the environment is kept for the next runs', () => {
    const phases = phasesOf(false);

    phases.scenariosBegin(['A scenario'], []);
    phases.scenariosEnd();
    phases.downBegins({ environmentKept: true });
    phases.downEnds();

    expect(recorded()).not.toHaveProperty('down');
  });

  it('tells a run started from the served report its plan, then each phase as it begins', () => {
    const told: string[] = [];
    const phases = phasesOf(false, (line) => told.push(line));
    const afterPlan = told.length;

    phases.upBegins();

    expect(afterPlan).toBe(1);
    expect(told).toHaveLength(2);
  });
});
