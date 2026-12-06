import type { ScenarioReference } from '../../../branches';
import type { ScenarioModel } from '../../../scenario-model';
import { caseProofOf, isCovered, strongestProof, type CaseProof, type PlayedProof } from '../cases/case-proof';
import type { PlayedSubject } from '../cases/case-subjects';
import { unprovenOf, wayNotReplayed } from '../cases/unproven-standing';
import type { Right } from '../model';

export interface PlayProof {
  readonly proof: PlayedProof | undefined;
  readonly waysNotPlayed: readonly string[];
  readonly scenarioNotPlayed: boolean;
}

export type ProofOfPlay = (scenario: ScenarioReference, trigger?: string) => PlayProof;

interface PlayProofReading {
  readonly action: string;
  readonly modelOf: ReadonlyMap<string, ScenarioModel>;
  readonly playedThrough: (model: ScenarioModel, action: string, trigger: string | undefined) => readonly PlayedSubject[];
  readonly proofOf: (key: string) => CaseProof | undefined;
}

/** Its own run proves a scenario, or the run of the way of doing it took a trigger by, as in the cases. */
export function proofOfPlayOf({ action, modelOf, playedThrough, proofOf }: PlayProofReading): ProofOfPlay {
  return (scenario, trigger) => {
    const model = modelOf.get(scenario.key);
    const plays = (model === undefined ? [{ proofKey: scenario.key }] : playedThrough(model, action, trigger)).map((play) => ({
      way: 'way' in play ? play.way : undefined,
      proof: proofOf(play.proofKey),
    }));
    const proof = strongestProof(plays.flatMap((play) => play.proof ?? []));
    if (proof !== 'notPlayed') return { proof, waysNotPlayed: [], scenarioNotPlayed: false };
    const ownProof = proofOf(scenario.key);
    const unplayed = plays.filter((play) => play.proof === 'notPlayed').map((play) => wayNotReplayed(play.way, ownProof));
    return { proof, waysNotPlayed: unplayed.flatMap((way) => way ?? []), scenarioNotPlayed: unplayed.some((way) => way === undefined) };
  };
}

export function provesSomething(play: Pick<PlayProof, 'proof'>): boolean {
  return isCovered(true, caseProofOf(play.proof));
}

/** Why the plays behind a right proved nothing, in the cases' words; undefined when one proved, or nothing was played. */
export function unprovenFieldsOf(plays: readonly PlayProof[]): Pick<Right, 'unproven' | 'notPlayedThrough'> | undefined {
  if (plays.length === 0 || plays.some(provesSomething)) return undefined;
  const standing = unprovenOf({
    failed: plays.some((play) => play.proof === 'failed'),
    outageNeverMet: plays.some((play) => play.proof === 'outageNeverMet'),
    waysNotPlayed: plays.flatMap((play) => play.waysNotPlayed),
    scenarioNotPlayed: plays.some((play) => play.scenarioNotPlayed),
  });
  if (standing === undefined) return undefined;
  return standing.standing === 'notPlayedThrough' ? { unproven: 'notPlayedThrough', notPlayedThrough: standing.ways } : { unproven: standing.standing };
}
