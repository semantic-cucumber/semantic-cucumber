import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { declaredSystemsOf } from '../../../../../../../../model/judgements/project/coverage/declared-systems';
import { type BoxContext, type BoxRun, type BoxSample, type BoxScenario } from './box-stage';
import type { CrossLinkReading } from './cross-lanes';
import type { HeadScenario } from './scenario-head';
import { isFrontCorpus } from '../../../../../../../../model/judgements/project/front-facet';
import type { ExecutionsRead } from '../../../../../../../../model/judgements/project/run/scenario-status';

type FacetPage = Parameters<typeof isFrontCorpus>[0][number];

/** What the Box reads of a report's model: its scenarios' runs, its systems and APIs, its actors, its pages. */
export interface BoxModel {
  readonly project?: string;
  readonly systems?: BoxContext['systems'];
  readonly stateSystems?: BoxContext['systems'];
  readonly apis?: BoxContext['apis'];
  readonly actorKinds?: Readonly<Record<string, string>>;
  readonly pages?: readonly FacetPage[];
  readonly execution?: { readonly byScenario: Readonly<Record<string, BoxRun & Record<string, unknown>>>; readonly variants?: ExecutionsRead['variants'] } | null;
  readonly incompleteness?: { readonly scenarios?: readonly { readonly key: string; readonly requests?: BoxContext['draftRequests'][string] }[] };
}

/** The scenario the page asks the Box to show, as its explorer chose it, and whether the explorer says it in its header. */
export interface BoxChoice {
  readonly scenario: HeadScenario & BoxScenario;
  readonly headed: boolean;
}

export function runOfScenario(scenario: BoxScenario, model: BoxModel): (BoxRun & Record<string, unknown>) | undefined {
  return model.execution ? model.execution.byScenario[runKeyOf(scenario)] : undefined;
}

export function statusOfScenario(scenario: BoxScenario, model: BoxModel): string | undefined {
  return runOfScenario(scenario, model)?.status;
}

/** What a phrase measured in the scenario, with its real payload. */
export function observedOf(scenario: BoxScenario, model: BoxModel): readonly BoxSample[] {
  return runOfScenario(scenario, model)?.observedEffects ?? [];
}

/**
 * What the Box reads of the report around a scenario. A Box zoomed into another service reads that service's run,
 * but the systems, APIs and actors of the report it is shown in.
 */
export function boxContextOf(host: BoxModel, read: BoxModel, headed: boolean, inline = false): BoxContext {
  const drafts = Object.fromEntries(
    ((read.incompleteness ?? {}).scenarios ?? [])
      .slice()
      .reverse()
      .map((entry) => [entry.key, entry.requests ?? []]),
  );
  return {
    systems: declaredSystemsOf(host),
    apis: host.apis ?? [],
    actorKinds: host.actorKinds ?? {},
    front: isFrontCorpus(host.pages ?? []),
    executed: Boolean(read.execution),
    draftRequests: drafts,
    headed,
    inline,
  };
}

export type { CrossLinkReading };
