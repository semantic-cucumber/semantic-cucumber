import type { SuitePlayed } from '../../../../configuration/project/run-filter';
import { runEndOf, type EndedExecution } from '../../../../model/judgements/project/run/stack-matrix';
import { isFrontCorpus } from '../../../../model/judgements/project/front-facet';
import { interruptionOf, playedScenariosOf, type PlayedGlimpse } from '../../../../model/judgements/project/run/played-scenarios';

/** A report of a run that played part of the suite, and where the last complete one is. */
export interface PartialRunBanner {
  readonly played: number;
  readonly total: number;
  readonly at: Date;
  readonly completeAddress?: string;
  /**
   * Its coverage is that of the use cases it played: the run says it played a part of the suite chosen by hand. A
   * front leaves out, after such a run, what it measures on its pages.
   */
  readonly countsThePlayedPart?: 'back' | 'front';
}

export type BannerReading = PlayedGlimpse & { readonly pages?: readonly { readonly kind: string }[] } & { readonly execution?: { readonly suitePlayed?: SuitePlayed; } & EndedExecution | null };

/**
 * The banner a report shows: the one whoever renders it found, told what its coverage counts by the run itself. A
 * run that says it played a part chosen by hand has its banner wherever its report is rendered, for its figures are
 * those of that part.
 */
export function partialRunShownOf(found: PartialRunBanner | undefined, model: BannerReading): PartialRunBanner | undefined {
  // The server finds as partial a run of the whole suite Cucumber stopped: its own banner says it, every scenario has a run.
  if (model.execution?.suitePlayed !== 'part') return interruptionOf(model) === undefined ? found : undefined;
  const countsThePlayedPart = isFrontCorpus(model.pages ?? []) ? 'front' : 'back';
  if (found !== undefined) return { ...found, countsThePlayedPart };
  const played = playedScenariosOf(model);
  const endedAt = runEndOf(model.execution);
  return played === undefined || endedAt === undefined ? undefined : { ...played, at: new Date(endedAt), countsThePlayedPart };
}
