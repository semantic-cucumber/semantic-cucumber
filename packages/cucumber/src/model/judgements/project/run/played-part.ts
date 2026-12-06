import { referenceKeyOf, type Execution, type ScenarioRun } from '../../../facts/run/execution';
import type { ScenarioEntry } from '../../../facts/project/scenarios';
import type { ScenarioModel } from '../../../scenario-model';
import type { DomainCoverage, DomainRouteCoverage, HttpCoverage } from '../coverage/http-coverage';
import type { RouteCoverages } from '../coverage/route-coverages';
import type { ActionEntry, EventEntry } from '../model';
import { buildSynthesis, type Synthesis } from '../synthesis';

/**
 * The coverage of a run that played part of the suite, counted on the use cases it played: each with every case it
 * expects and every scenario written for it. The figures of the whole suite stay beside it, where a run of the whole
 * suite proves them.
 */
export interface PlayedPart {
  /** The use cases a scenario of one act played in the run, an event's included. */
  readonly useCases: readonly string[];
  readonly synthesis: Synthesis;
  /** What is counted of the routes those use cases declare; null without an inventory. */
  readonly http: CountedRoutes | null;
  /** The routes those use cases declare, under the tags of each domain; null without an inventory. */
  readonly routesByDomain: readonly DomainRouteCoverage[] | null;
}

const COUNTED_OF_THE_ROUTES = ['total', 'covered', 'percent', 'attached', 'written', 'withoutScenario', 'notPlayed', 'failed', 'uncalled', 'coveredRoutes', 'attachedRoutes'] as const;

/** What a coverage counts of the routes, apart from what the inventory holds whatever the run. */
export type CountedRoutes = Pick<HttpCoverage, (typeof COUNTED_OF_THE_ROUTES)[number]>;

export interface PlayedPartReading {
  /** The scenarios of one act at most, as the analysis read them. */
  readonly models: readonly ScenarioModel[];
  /** Their runs on the stack of reference. */
  readonly execution: readonly ScenarioRun[] | undefined;
  readonly actions: readonly ActionEntry[];
  readonly scenariosWithOneAct: readonly ScenarioEntry[];
  readonly events: readonly EventEntry[];
  readonly whole: RouteCoverages;
  readonly routesOf: (useCases: ReadonlySet<string>) => RouteCoverages;
}

/**
 * The part a run played, held apart from the whole suite: only for a run that says it played a part chosen by hand.
 * A stack narrower than the default one keeps the totals of the whole suite, which tell how far its migration has come.
 */
export function playedPartOf(run: Pick<Execution, 'suitePlayed'> | null, reading: PlayedPartReading): { readonly playedPart?: PlayedPart } {
  if (run?.suitePlayed !== 'part') return {};
  const names = playedUseCasesOf(reading.models, reading.execution ?? []);
  const actions = reading.actions.filter((action) => names.has(action.name));
  const events = reading.events.filter((event) => event.useCases.some((useCase) => names.has(useCase)));
  const routes = reading.routesOf(names);
  return {
    playedPart: {
      useCases: actions.map((action) => action.name),
      synthesis: buildSynthesis(actions, reading.scenariosWithOneAct, events),
      http: routes.http === null ? null : countedRoutesOf(routes.http),
      routesByDomain: routesByDomainOf(reading.whole.domainCoverage, routes.domainCoverage),
    },
  };
}

function countedRoutesOf(http: HttpCoverage): CountedRoutes {
  return Object.fromEntries(COUNTED_OF_THE_ROUTES.flatMap((name) => (http[name] === undefined ? [] : [[name, http[name]]]))) as unknown as CountedRoutes;
}

function playedUseCasesOf(models: readonly ScenarioModel[], runs: readonly ScenarioRun[]): Set<string> {
  const played = new Set(runs.map(referenceKeyOf));
  return new Set(models.filter((model) => played.has(model.key)).flatMap((model) => [...model.actions, ...(model.triggered ?? [])]));
}

/**
 * A domain keeps its line: counted on the routes of the part, or as the whole suite counts it when its tags have no
 * route at all, or without a route to count when the use cases played declare none under its tags.
 */
function routesByDomainOf(whole: DomainCoverage | null, part: DomainCoverage | null): DomainRouteCoverage[] | null {
  if (whole === null || part === null) return null;
  return whole.perDomain.map((domain) => {
    const counted = part.perDomain.find((each) => each.domain === domain.domain && each.total > 0);
    if (counted !== undefined) return counted;
    return domain.total === 0 ? domain : { domain: domain.domain, covered: 0, total: 0, percent: 0 };
  });
}
