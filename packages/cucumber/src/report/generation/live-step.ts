import { markedLine } from '../../support/run-stream';
import type * as messages from '@cucumber/messages';
import type { ScenarioStatus } from '../../model/facts/run/execution';
import { errorSummary, type Attempt } from '../../model/facts/run/step-outcomes';

/** A step of a scenario as the IDE follows it during the run: begun, or finished with how it went. */
export interface LiveStep {
  readonly scenario: string;
  readonly index: number;
  readonly total: number;
  readonly text: string;
  readonly status: ScenarioStatus | 'running';
  readonly durationMs?: number;
  readonly message?: string;
}

/**
 * The line for the IDE as a step of the scenario begins — no result yet — or ends; none for a hook, which is no step
 * of the scenario.
 */
export function liveStepLine(
  attempt: Attempt & { readonly pickle: { readonly name: string } },
  testStepId: string,
  result: messages.TestStepResult | undefined,
  statusOf: (status: messages.TestStepResultStatus) => ScenarioStatus,
): string | undefined {
  const pickleStepId = attempt.testCase.testSteps.find((testStep) => testStep.id === testStepId)?.pickleStepId;
  const index = attempt.pickle.steps.findIndex((step) => step.id === pickleStepId);
  if (pickleStepId === undefined || index === -1) return undefined;
  const base = { scenario: attempt.pickle.name, index, total: attempt.pickle.steps.length, text: attempt.pickle.steps[index]!.text };
  if (result === undefined) return line({ ...base, status: 'running' });
  const status = statusOf(result.status);
  const message = status === 'failed' && result.message !== undefined ? errorSummary(result.message) : '';
  return line({ ...base, status, durationMs: millisecondsOf(result.duration), ...(message === '' ? {} : { message }) });
}

function line(step: LiveStep): string {
  return markedLine('step', step);
}

function millisecondsOf(duration: messages.Duration): number {
  return Math.round(Number(duration.seconds) * 1000 + duration.nanos / 1_000_000);
}
