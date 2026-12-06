import { runKey, type ScenarioRun, type ScenarioStatus } from '../../../facts/run/execution';

/**
 * Where a case the suite writes stands against a run: proven by a scenario that played and passed,
 * written but not played on this stack, or played and failed. Without a run there is nothing to prove against,
 * and what is written counts, as `check` always did.
 */
export type CaseProof = 'proven' | 'failed' | 'notPlayed';

const STRENGTH: readonly CaseProof[] = ['notPlayed', 'failed', 'proven'];

/** How each scenario stands against the run; undefined for all when there was no run to judge by. */
export function scenarioProofs(execution: readonly ScenarioRun[] | undefined): (key: string) => CaseProof | undefined {
  if (execution === undefined || execution.length === 0) return () => undefined;
  const statusOf = new Map(execution.map((run) => [runKey(run), run.status]));
  return (key) => proofOfStatus(statusOf.get(key));
}

export function proofOfStatus(status: ScenarioStatus | undefined): CaseProof {
  if (status === undefined || NEVER_RAN.includes(status)) return 'notPlayed';
  return status === 'passed' ? 'proven' : 'failed';
}

// A step without definition, pending or skipped stops the scenario before it proves or breaks anything.
const NEVER_RAN: readonly ScenarioStatus[] = ['undefined', 'pending', 'skipped'];

/** A case is as proven as its best scenario: one that passed proves it, whatever the others did. */
export function strongestProof(proofs: Iterable<CaseProof>): CaseProof | undefined {
  let best: CaseProof | undefined;
  for (const proof of proofs) if (best === undefined || STRENGTH.indexOf(proof) > STRENGTH.indexOf(best)) best = proof;
  return best;
}

/** A case covered: proven when a run judges it, written otherwise. */
export function isCovered(written: boolean, proof: CaseProof | undefined): boolean {
  return proof === undefined ? written : proof === 'proven';
}

/**
 * A play's proof once a posed failure is read: one never met proves nothing of that case, whatever the scenario did.
 * A scenario the run did not play met nothing either, and stays not played: its outage was never tried.
 */
export type PlayedProof = CaseProof | 'outageNeverMet';

export function proofUnderPosedFailure(proven: CaseProof | undefined, posedFailureNeverMet: boolean): PlayedProof | undefined {
  return (proven === 'proven' || proven === 'failed') && posedFailureNeverMet ? 'outageNeverMet' : proven;
}

/** What the cases keep of it: an outage never met stands as not played. */
export function caseProofOf(played: PlayedProof | undefined): CaseProof | undefined {
  return played === 'outageNeverMet' ? 'notPlayed' : played;
}
