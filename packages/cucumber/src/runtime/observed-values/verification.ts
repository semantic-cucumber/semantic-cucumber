import { AsyncLocalStorage } from 'node:async_hooks';
import { inspect } from 'node:util';
import { describeProvenance, type AttemptReading, type Provenance } from './provenance';
import { showDataInMessage } from './read-only-view';

export interface Check {
  readonly provenance: Provenance;
  readonly kind: string;
  /** The elements that made the check pass. Absent when the check points at none: the whole reading is then what it stood on. */
  readonly evidence?: readonly unknown[];
  /** Absent when it cannot be told: a function of the author's, a value. */
  readonly elementsRead?: readonly unknown[];
}

export type StandsOn = readonly unknown[] | 'kept' | undefined;

export interface Attempt<Returned> {
  readonly returned: Returned;
  readonly checks: readonly Check[];
}

interface AttemptInProgress {
  readonly reading: AttemptReading;
  readonly checks: Check[];
  over: boolean;
}

const attemptInProgress = new AsyncLocalStorage<AttemptInProgress>();

export async function verifyingAttempt<Returned>(reading: AttemptReading, callback: () => Returned | Promise<Returned>): Promise<Attempt<Returned>> {
  const attempt: AttemptInProgress = { reading, checks: [], over: false };
  try {
    const returned = await attemptInProgress.run(attempt, callback);
    return { returned, checks: attempt.checks };
  } catch (failure) {
    // One told by a check has its message already written, from the data.
    if (!(failure instanceof Error && toldFailures.has(failure))) showDataInMessage(failure);
    throw failure;
  } finally {
    // A timer the callback started keeps the context of the attempt: a check it makes later would prove a step
    // that has already passed, or the next attempt of one that failed.
    attempt.over = true;
  }
}

// A check that fails is not kept: a callback that swallows the failure has verified nothing.
export function check(provenance: Provenance, kind: string, verify: () => readonly unknown[] | void, standsOn?: StandsOn): void {
  const attempt = attemptInProgress.getStore();
  const called = `should.${kind} was called on ${describeProvenance(provenance)}`;
  if (attempt === undefined || attempt.over) throw new Error(`${called}, outside the Then where it was observed.`);
  if (attempt.reading !== provenance.reading) throw new Error(`${called}, which was not observed in this Then. ${toldApart(attempt.reading, provenance.reading)}`);
  if (provenance.nature === 'mixed') {
    throw new Error(`${called}, which joins what was observed in this Then with values of unknown origin. They cannot be verified together.`);
  }
  const kept = failingAs(`should.${kind} failed on ${describeProvenance(provenance)}.`, verify) ?? [];
  // What was computed points at no element observed, and so does a check that kept none.
  const pointsAtElements = kept.length > 0 && provenance.nature !== 'derived';
  const read = standsOn === 'kept' ? kept : standsOn;
  attempt.checks.push({ provenance, kind, ...(pointsAtElements ? { evidence: [...kept] } : {}), ...(read === undefined ? {} : { elementsRead: [...read] }) });
}

const toldFailures = new WeakSet<Error>();

// The failure is written on the error itself: an assertion of the author keeps the difference it found. A failure
// already written is the one of a check made inside this one.
function failingAs<Returned>(told: string, verify: () => Returned): Returned {
  try {
    return verify();
  } catch (failure) {
    if (!(failure instanceof Error && toldFailures.has(failure))) showDataInMessage(failure);
    if (!(failure instanceof Error)) throw new Error(`${told} ${inspect(failure)}`, { cause: failure });
    if (!toldFailures.has(failure) && Reflect.set(failure, 'message', `${told} ${failure.message}`)) toldFailures.add(failure);
    throw failure;
  }
}

function toldApart(observed: AttemptReading, verified: AttemptReading): string {
  if (observed.source !== verified.source) return `What was observed in this Then is ${observed.source}.`;
  return 'It was read at another attempt, or when the same step was played before.';
}

export function refuseNothingVerified(checks: readonly Check[], reading: AttemptReading, remedy: string): void {
  if (checks.length > 0) return;
  throw new Error(`${reading.source} was observed, and nothing was verified. ${remedy}`);
}
