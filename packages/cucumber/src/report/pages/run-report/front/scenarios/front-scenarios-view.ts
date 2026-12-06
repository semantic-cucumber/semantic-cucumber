import type { WaysBarScreen } from '../../back/explorer/screens/scenario/box/scenario-head';
import type { CatalogText } from '../../../../../support/view-text';

export interface FrontScenarioReading {
  readonly feature: string;
  readonly journey?: readonly string[];
  /** The acts a scenario set apart from the measure plays, in order. */
  readonly playedActs?: readonly string[];
}

export function frontJourneyOf(
  journey: readonly string[] | undefined,
  declaredRoutes: readonly string[],
  pageNameOf: (route: string) => string,
): { readonly route: string; readonly name: string; readonly declared: boolean }[] {
  return (journey || []).map((route) => ({ route, name: pageNameOf(route), declared: declaredRoutes.includes(route) }));
}

export interface FrontScenarioHeadLabels<S> {
  readonly scenarioName: (scenario: S) => string;
  readonly pageName: (route: string) => string;
}

export interface FrontScenarioHeadScreen {
  readonly name: string;
  readonly journey: { readonly label: CatalogText; readonly stops: readonly { readonly route: string; readonly name: string; readonly declared: boolean }[] } | null;
  readonly ways: WaysBarScreen | null;
  readonly severalActs?: { readonly title: CatalogText; readonly why: CatalogText; readonly remedy: CatalogText; readonly acts: readonly string[] };
}

export function frontScenarioHeadScreenOf<S extends FrontScenarioReading>(
  scenario: S | undefined,
  shown: S | undefined,
  declaredRoutes: readonly string[],
  ways: WaysBarScreen | null,
  labels: FrontScenarioHeadLabels<S>,
): FrontScenarioHeadScreen | null {
  if (scenario === undefined) return null;
  const stops = frontJourneyOf(shown?.journey, declaredRoutes, labels.pageName);
  const acts = scenario.playedActs ?? [];
  return {
    name: labels.scenarioName(scenario),
    journey: stops.length ? { label: { key: 'front.scenario.journey' }, stops } : null,
    ways,
    ...(acts.length > 1 ? { severalActs: severalActsOf(acts) } : {}),
  };
}

function severalActsOf(acts: readonly string[]): NonNullable<FrontScenarioHeadScreen['severalActs']> {
  return {
    title: { key: 'box.severalActs.title', params: { count: acts.length } },
    why: { key: 'front.scenario.severalActs.why' },
    remedy: { key: 'front.scenario.severalActs.remedy' },
    acts,
  };
}
