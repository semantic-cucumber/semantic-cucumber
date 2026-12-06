import type { HttpRoute } from '../../../../analysis/declarations/actions';
import type { FeatureDomains } from '../../../../analysis/sources/feature-domains';
import { referenceKeyOf, type ScenarioRun } from '../../../facts/run/execution';
import type { ScenarioModel } from '../../../scenario-model';
import { proofOfStatus } from '../cases/case-proof';
import type { ReportAnalysis } from '../model';
import type { HttpRoutesInput } from '../route-reading';
import type { UseCaseIndex } from '../use-cases/use-case-index';
import { buildHttpCoverage, domainRouteCoverage, routeOfCall, type DomainCoverage, type HttpCoverage, type PlayedRoutes } from './http-coverage';
import { domainUseCasesOf, routesTaggedElsewhereOf } from './routes-tagged-elsewhere';

/** What the coverage of the routes reads beside the inventory. */
export interface RouteCoverageReading {
  /** The analysis whose scenarios play one act at most: the ones a coverage counts. */
  readonly counted: ReportAnalysis;
  readonly index: UseCaseIndex;
  readonly featureDomains: FeatureDomains;
  /** The runs of the counted scenarios, on every stack played. */
  readonly runs: readonly ScenarioRun[];
  /** Their runs on the stack of reference; absent without a run. */
  readonly execution: readonly ScenarioRun[] | undefined;
}

export interface RouteCoverages {
  readonly http: HttpCoverage | null;
  readonly domainCoverage: DomainCoverage | null;
}

/** The coverage of the routes, read once for the whole suite, and on demand for the routes some use cases declare. */
export function routeCoverageReader(http: HttpRoutesInput | undefined, reading: RouteCoverageReading): { readonly whole: RouteCoverages; readonly ofUseCases: (useCases: ReadonlySet<string>) => RouteCoverages } {
  return { whole: routeCoveragesOf(http, reading), ofUseCases: (useCases) => routeCoveragesOfUseCases(http, reading, useCases) };
}

/** The coverage of the routes, whole and by domain; none without an inventory. */
function routeCoveragesOf(http: HttpRoutesInput | undefined, reading: RouteCoverageReading, isCounted?: (route: HttpRoute) => boolean): RouteCoverages {
  if (http === undefined) return { http: null, domainCoverage: null };
  const routesPlayed = playedRoutes(reading.counted, reading.execution);
  return { http: httpCoverageOf(http, reading, routesPlayed, isCounted), domainCoverage: domainCoverageOf(http, reading, routesPlayed, isCounted) };
}

/** The same coverage, counted on the routes these use cases declare and on nothing else of the inventory. */
function routeCoveragesOfUseCases(http: HttpRoutesInput | undefined, reading: RouteCoverageReading, useCases: ReadonlySet<string>): RouteCoverages {
  if (http === undefined) return { http: null, domainCoverage: null };
  const actions = reading.counted.actions.filter((action) => useCases.has(action.description));
  const declared = new Set(actions.flatMap((action) => action.routes.flatMap((route) => routeOfCall(route, http.routes) ?? [])));
  // A call is still joined to the whole inventory: one that reached the route of another use case proves none of these.
  return routeCoveragesOf(http, { ...reading, counted: { ...reading.counted, actions } }, (route) => declared.has(route));
}

function httpCoverageOf(http: HttpRoutesInput, { counted, runs }: RouteCoverageReading, routesPlayed: PlayedRoutes, isCounted?: (route: HttpRoute) => boolean): HttpCoverage {
  return buildHttpCoverage(
    http.routes,
    counted.actions.flatMap((a) => a.routes),
    http.exclude,
    counted.actions.filter((a) => a.routes.length === 0).length,
    runs.flatMap((run) => run.sutCalls ?? []),
    routesPlayed,
    isCounted,
  );
}

function domainCoverageOf(http: HttpRoutesInput, { counted, index, featureDomains }: RouteCoverageReading, routesPlayed: PlayedRoutes, isCounted?: (route: HttpRoute) => boolean): DomainCoverage {
  const useCases = domainUseCasesOf(counted.actions, index);
  const taggedElsewhere = routesTaggedElsewhereOf(http.routes, http.domainTags ?? {}, featureDomains.names(), useCases, http.exclude);
  return { ...domainRouteCoverage(http.routes, http.domainTags ?? {}, featureDomains.names(), useCases, routesPlayed, http.exclude, isCounted), taggedElsewhere };
}

/**
 * The routes the suite plays: declared by an action a scenario performs; with a run, each scenario that passed, a way
 * of a front's scenario counted for that scenario, with the routes of the actions it performs and the requests it sent.
 */
function playedRoutes(result: ReportAnalysis, execution: readonly ScenarioRun[] | undefined): PlayedRoutes {
  const routesOf = new Map(result.actions.map((action) => [action.description, action.routes]));
  const declaredBy = (model: ScenarioModel): HttpRoute[] => model.actions.flatMap((action) => routesOf.get(action) ?? []);
  const written = result.models.flatMap(declaredBy);
  if (execution === undefined || execution.length === 0) return { written };
  const modelOf = new Map(result.models.map((model) => [model.key, model]));
  const plays = execution.flatMap((run) => {
    const model = modelOf.get(referenceKeyOf(run));
    return model === undefined ? [] : [{ declared: declaredBy(model), calls: run.sutCalls ?? [], proof: proofOfStatus(run.status) }];
  });
  return { written, plays };
}
