import { withoutSecrets } from '@semantic-cucumber/system/internal';
import type * as messages from '@cucumber/messages';
import type { ScenarioStatus } from './execution';

/** How one step of a scenario went: the report marks it in the Gherkin, the failing one with its error. */
export interface StepOutcome {
  readonly text: string;
  readonly status: ScenarioStatus;
  /** Why it failed — the assertion's message, without the stack the reader cannot act on. */
  readonly message?: string;
}

/** A hook that failed: Cucumber fails the scenario by it, though none of its steps did. */
export interface FailedHook {
  readonly kind: 'before' | 'after';
  readonly message: string;
}

/** What Cucumber holds of one scenario's attempt: its steps, the test steps that ran them, their results. */
export interface Attempt {
  readonly pickle: { readonly steps: readonly { readonly id: string; readonly text: string }[] };
  readonly testCase: { readonly testSteps: readonly { readonly id: string; readonly pickleStepId?: string }[] };
  readonly stepResults: Readonly<Record<string, messages.TestStepResult>>;
}

const MESSAGE_LIMIT = 600;

/** Each step of a scenario, in order, with its outcome; the message only where a step did not pass. */
export function stepOutcomes(attempt: Attempt, statusOf: (status: messages.TestStepResultStatus) => ScenarioStatus): StepOutcome[] {
  const testStepByPickle = new Map<string, string>();
  for (const testStep of attempt.testCase.testSteps) {
    if (testStep.pickleStepId !== undefined) testStepByPickle.set(testStep.pickleStepId, testStep.id);
  }
  return attempt.pickle.steps.map((step) => {
    const testStepId = testStepByPickle.get(step.id);
    const result = testStepId !== undefined ? attempt.stepResults[testStepId] : undefined;
    const status = result ? statusOf(result.status) : 'unknown';
    const message = status === 'failed' && result?.message !== undefined ? errorSummary(result.message) : undefined;
    return { text: step.text, status, ...(message !== undefined && message !== '' ? { message } : {}) };
  });
}

/** The hooks of a scenario that failed, told by the place Cucumber plays them at: before its first step, or after. */
export function failedHooksOf(attempt: Attempt, statusOf: (status: messages.TestStepResultStatus) => ScenarioStatus): FailedHook[] {
  const { testSteps } = attempt.testCase;
  const firstStep = testSteps.findIndex((testStep) => testStep.pickleStepId !== undefined);
  return testSteps.flatMap((testStep, index) => {
    const result = attempt.stepResults[testStep.id];
    if (testStep.pickleStepId !== undefined || result === undefined || statusOf(result.status) !== 'failed') return [];
    return [{ kind: firstStep === -1 || index < firstStep ? 'before' : 'after', message: errorSummary(result.message ?? '') }];
  });
}

/**
 * The part of an error a reader of the report can act on: its message, not the stack of frames
 * inside the library and the test runner — and bounded, a diff of two large payloads can run long.
 */
export function errorSummary(message: string): string {
  const lines = message.split('\n');
  const firstFrame = lines.findIndex((line) => /^\s+at\s/.test(line));
  // « Error: » says nothing the red line does not already say.
  const kept = (firstFrame === -1 ? lines : lines.slice(0, firstFrame)).join('\n').trim().replace(/^Error:\s*/, '');
  // Before the cut: a secret it falls on loses the end that tells it is one.
  const published = withoutSecrets(kept);
  return published.length > MESSAGE_LIMIT ? `${wholeWordsOf(published.slice(0, MESSAGE_LIMIT))}…` : published;
}

// A path cut in its middle is no longer known for a folder of the machine, and tells the start of its name.
const LONGEST_WORD_DROPPED = 200;

function wholeWordsOf(cut: string): string {
  const lastWord = /\S*$/.exec(cut)![0];
  return lastWord.length > LONGEST_WORD_DROPPED ? cut : cut.slice(0, cut.length - lastWord.length).trimEnd();
}
