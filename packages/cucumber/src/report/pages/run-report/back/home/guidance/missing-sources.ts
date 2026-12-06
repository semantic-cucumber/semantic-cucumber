import { declaredSystemsOf } from '../../../../../../model/judgements/project/coverage/declared-systems';

/** The sources of a report, the gravest first: by the part of the report each one's absence leaves mute. */
const REPORT_SOURCES = [
  'useCases',
  'routeInventory',
  'run',
  'actors',
  'featureFolders',
  'apiTags',
  'systems',
  'externalApis',
  'anonymousActor',
] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

/** What the report model says of its sources: the slice of it this reading needs. */
export interface SourcesReading {
  readonly actions: readonly { readonly constant: string | null }[];
  readonly http: unknown;
  /** `unclaimedTags` is absent from a model frozen before it was kept. */
  readonly domainCoverage: { readonly perDomain: readonly unknown[]; readonly unclaimedTags?: readonly unknown[] } | null;
  readonly execution: unknown;
  readonly actorKinds?: Readonly<Record<string, string>>;
  readonly featureDomains?: { readonly flat: boolean };
  readonly systems: readonly unknown[];
  readonly stateSystems: readonly unknown[];
  readonly apis: readonly unknown[];
  readonly routesUnsought?: true;
}

/**
 * The sources missing for the whole project, the gravest first. Git is none of them: a frozen model never carries it,
 * so its absence would tell nothing of the project.
 */
export function missingSources(model: SourcesReading): ReportSource[] {
  const actorKinds = Object.values(model.actorKinds ?? {});
  const coverage = model.domainCoverage;
  const missing: Readonly<Record<ReportSource, boolean>> = {
    useCases: !model.actions.some((action) => action.constant !== null),
    routeInventory: (model.http === null || model.http === undefined) && model.routesUnsought !== true,
    run: model.execution === null || model.execution === undefined,
    actors: actorKinds.length === 0,
    featureFolders: model.featureDomains?.flat === true,
    apiTags: coverage !== null && coverage.perDomain.length === 0 && coverage.unclaimedTags !== undefined && coverage.unclaimedTags.length === 0,
    systems: declaredSystemsOf(model).length === 0,
    externalApis: model.apis.length === 0,
    anonymousActor: actorKinds.length > 0 && !actorKinds.includes('anonymous'),
  };
  return REPORT_SOURCES.filter((source) => missing[source]);
}
