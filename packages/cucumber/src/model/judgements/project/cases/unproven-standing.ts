import type { CaseProof } from './case-proof';

export type UnprovenStanding =
  | { readonly standing: 'failed' }
  | { readonly standing: 'outageNeverMet' }
  | { readonly standing: 'notPlayedThrough'; readonly ways: readonly string[] }
  | { readonly standing: 'notPlayed' };

export interface UnprovenPlays {
  readonly failed: boolean;
  readonly outageNeverMet: boolean;
  readonly waysNotPlayed: readonly string[];
  readonly scenarioNotPlayed: boolean;
}

/** The one order the report and the editor tell it in: a failure says most, then an outage never met, then the ways. */
export function unprovenOf(plays: UnprovenPlays): UnprovenStanding | undefined {
  if (plays.failed) return { standing: 'failed' };
  if (plays.outageNeverMet) return { standing: 'outageNeverMet' };
  if (plays.waysNotPlayed.length > 0 && !plays.scenarioNotPlayed) return { standing: 'notPlayedThrough', ways: [...new Set(plays.waysNotPlayed)].sort() };
  return plays.scenarioNotPlayed || plays.waysNotPlayed.length > 0 ? { standing: 'notPlayed' } : undefined;
}

/** One reading for the report and the editor, so that a case written and not proven is never told two ways. */
export function unprovenStandingOf(entry: { readonly proof?: CaseProof | undefined; readonly notPlayedThrough?: readonly string[] | undefined }): UnprovenStanding {
  const through = entry.notPlayedThrough;
  return unprovenOf({ failed: entry.proof === 'failed', outageNeverMet: false, waysNotPlayed: through ?? [], scenarioNotPlayed: through === undefined }) ?? { standing: 'notPlayed' };
}

/** A way of doing counts as not replayed only when the run played the scenario it replays. */
export function wayNotReplayed(way: string | undefined, ownProof: CaseProof | undefined): string | undefined {
  return way !== undefined && ownProof !== 'notPlayed' ? way : undefined;
}
