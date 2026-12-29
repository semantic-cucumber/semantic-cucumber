import { interruptionOf, type Interruption, type PlayedGlimpse } from '../../../../model/judgements/project/run/played-scenarios';
import { runEndOf, type EndedExecution } from '../../../../model/judgements/project/run/stack-matrix';
import { isFrontCorpus } from '../../../../model/judgements/project/front-facet';

/** A report of a run Cucumber stopped before some of its scenarios: how many it started, and when. */
export interface InterruptedRunBanner extends Interruption {
  readonly at: Date;
  readonly completeAddress?: string;
  readonly frontMeasuresLeftOut?: true;
}

/**
 * The banner of an interrupted run, told by the run itself wherever its report is rendered, leading to the last complete
 * run the server found; none for any other run.
 */
export function interruptedRunShownOf(
  model: PlayedGlimpse & { readonly execution?: EndedExecution | null; readonly pages?: Parameters<typeof isFrontCorpus>[0] },
  found?: { readonly completeAddress?: string },
): InterruptedRunBanner | undefined {
  const interruption = interruptionOf(model);
  const endedAt = runEndOf(model.execution);
  if (interruption === undefined || endedAt === undefined) return undefined;
  // A partial run of a front shows its own banner above this one, which says it already.
  const ofAFront = isFrontCorpus(model.pages ?? []) && model.execution?.suitePlayed !== 'part';
  return {
    ...interruption,
    at: new Date(endedAt),
    ...(found?.completeAddress === undefined ? {} : { completeAddress: found.completeAddress }),
    ...(ofAFront ? { frontMeasuresLeftOut: true as const } : {}),
  };
}
