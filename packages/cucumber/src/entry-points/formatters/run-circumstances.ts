import type * as messages from '@cucumber/messages';
import type { RunProvenance } from '../../model/facts/run/run-file';
import { LIBRARY_VERSION } from '../../support/library-version';

/** When a run and each of its scenarios started, and what played them, as Cucumber's messages tell it. */
export class RunCircumstances {
  private startedAt: number | undefined;
  private environment: RunProvenance['environment'];
  // A scenario played again starts again under the same test case: its last attempt is the one the run keeps.
  private readonly scenarioStarts = new Map<string, number>();

  readonly listen = ({ meta, testRunStarted, testCaseStarted }: messages.Envelope): void => {
    if (meta !== undefined) this.environment = { node: meta.runtime.version ?? '', cucumber: meta.implementation.version ?? '', os: meta.os.name, osVersion: meta.os.version ?? '' };
    if (testRunStarted !== undefined) this.startedAt = millisecondsOf(testRunStarted.timestamp);
    if (testCaseStarted !== undefined) this.scenarioStarts.set(testCaseStarted.testCaseId, millisecondsOf(testCaseStarted.timestamp));
  };

  startOf(testCaseId: string): number | undefined {
    return this.scenarioStarts.get(testCaseId);
  }

  get provenance(): RunProvenance {
    return {
      libraryVersion: LIBRARY_VERSION,
      ...(this.startedAt === undefined ? {} : { startedAt: new Date(this.startedAt).toISOString() }),
      ...(this.environment === undefined ? {} : { environment: this.environment }),
    };
  }
}

function millisecondsOf({ seconds, nanos }: messages.Timestamp): number {
  return Number(seconds) * 1000 + Math.floor(nanos / 1_000_000);
}
