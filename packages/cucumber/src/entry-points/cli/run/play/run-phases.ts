import { RUN_TIMINGS_FILE } from '../../../../configuration/project/reports-layout';
import path from 'node:path';
import type { RunEnv } from '../../../../configuration/project/run-config';
import {
  expectedDurations,
  readRunTimings,
  scenarioWeights,
  withRunRecorded,
  writeRunTimings,
} from '../../../../configuration/project/run-timings';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import { PhaseRecorder, phasesOf } from '../run-progress';

export interface RunPhasesFacts {
  readonly env: RunEnv | undefined;
  readonly reports: string;
  readonly stackName: string;
  readonly partial: boolean;
}

export class RunPhases {
  private readonly recorder: PhaseRecorder;
  private completed = false;

  constructor(
    private readonly facts: RunPhasesFacts,
    tell: (line: string) => void,
  ) {
    this.recorder = new PhaseRecorder(tell);
    this.recorder.plan({ phases: this.declared(), expected: expectedDurations(readRunTimings(this.timingsFile), facts.stackName) });
  }

  upBegins(): void {
    if (this.declared().includes('up')) this.recorder.begin({ phase: 'up' });
  }

  scenariosBegin(planned: readonly string[], previousRuns: readonly ScenarioRun[]): void {
    this.recorder.begin({ phase: 'scenarios', total: planned.length, ...scenarioWeights(previousRuns, planned) });
  }

  scenariosEnd(): void {
    this.recorder.end();
    this.completed = true;
  }

  downBegins({ environmentKept }: { readonly environmentKept: boolean }): void {
    if (!environmentKept && this.declared().includes('down')) this.recorder.begin({ phase: 'down' });
  }

  downEnds(): void {
    this.recorder.end();
    // Only a complete run tells what the next one will take: a partial one plays part of the suite.
    if (this.completed && !this.facts.partial) {
      this.recordTimings();
    }
  }

  private recordTimings(): void {
    try {
      writeRunTimings(this.timingsFile, withRunRecorded(readRunTimings(this.timingsFile), this.facts.stackName, this.recorder.durations()));
    } catch {
      // An estimate for the next run: not worth the result of this one.
    }
  }

  private declared(): ReturnType<typeof phasesOf> {
    return phasesOf(this.facts.env);
  }

  private get timingsFile(): string {
    return path.resolve(this.facts.reports, RUN_TIMINGS_FILE);
  }
}
