import type { CatalogText, Listed } from '../../../../../support/view-text';
import { countsSum } from '../../../../../model/judgements/project/coverage/action-coverage';
import { actionBreakdownOf } from '../pages/action-counts';
import type { Tier } from '../../back/home/header/home-header-view';
import type { HomeActionCoverage } from './front-home-view';
import { percentOf } from '../../../../../model/judgements/project/coverage/percent';

type FractionKey = 'front.health.scenariosFraction' | 'front.health.actionsFraction' | 'front.health.casesFraction';

export interface FrontGauge {
  readonly label: CatalogText;
  readonly done: number;
  readonly total: number;
  readonly percent: number;
  readonly explanation: CatalogText;
  readonly counted: FractionKey;
  readonly section?: 'fhActions' | 'fhRights';
  /** A front declaring no use case has no case to count: the gauge says so rather than 0 %. */
  readonly none?: CatalogText;
  /** What the fraction adds, when it adds a count that is sure and one that is estimated. */
  readonly breakdown?: Listed;
}

export function frontHealthOf(
  played: { readonly passed: number; readonly total: number },
  coverage: Pick<HomeActionCoverage, 'pages'> | null | undefined,
  useCaseCases: { readonly covered: number; readonly total: number },
  rights: { readonly done: number; readonly total: number } | null,
): FrontGauge[] {
  const percentOrZeroOf = (done: number, total: number): number => (total ? percentOf(done, total) : 0);
  const pages = coverage ? coverage.pages : [];
  const actions = countsSum(pages);
  const breakdown = actionBreakdownOf({ declared: countsSum(pages.map((page) => page.declared)), undeclared: countsSum(pages.map((page) => page.undeclared)) });
  return [
    { label: { key: 'front.health.scenariosGreen' }, explanation: { key: 'front.health.scenariosGreenExplained' }, counted: 'front.health.scenariosFraction', done: played.passed, total: played.total, percent: percentOrZeroOf(played.passed, played.total) },
    ...(actions.total
      ? [
          {
            label: { key: 'front.health.actionsTouched' as const },
            explanation: { key: 'front.health.actionsTouchedExplained' as const },
            counted: 'front.health.actionsFraction' as const,
            done: actions.touched,
            total: actions.total,
            percent: percentOrZeroOf(actions.touched, actions.total),
            section: 'fhActions' as const,
            ...(breakdown === null ? {} : { breakdown }),
          },
        ]
      : []),
    {
      label: { key: 'front.health.useCaseCases' },
      explanation: { key: 'front.health.useCaseCasesExplained' },
      counted: 'front.health.casesFraction',
      done: useCaseCases.covered,
      total: useCaseCases.total,
      percent: percentOrZeroOf(useCaseCases.covered, useCaseCases.total),
      ...(useCaseCases.total === 0 ? { none: { key: 'front.useCases.none' } as const } : {}),
    },
    ...(rights === null ? [] : [{ label: { key: 'front.health.rightsTested' as const }, explanation: { key: 'front.health.rightsTestedExplained' as const }, counted: 'front.health.casesFraction' as const, done: rights.done, total: rights.total, percent: percentOrZeroOf(rights.done, rights.total), section: 'fhRights' as const }]),
  ];
}

export interface FrontGaugeScreen {
  readonly label: CatalogText;
  readonly percent: number;
  readonly fraction: CatalogText;
  readonly tier: Tier;
  readonly section: 'fhActions' | 'fhRights' | null;
  readonly explanation: CatalogText;
  readonly go: CatalogText | null;
  readonly none: CatalogText | null;
  readonly breakdown: Listed | null;
}

const GO_TO_SECTION: Readonly<Record<'fhActions' | 'fhRights', CatalogText>> = {
  fhActions: { key: 'front.health.actionsGo' },
  fhRights: { key: 'front.health.rightsGo' },
};

export function frontGaugesScreenOf(gauges: readonly FrontGauge[], tierOf: (percent: number) => Tier): FrontGaugeScreen[] {
  return gauges.map((gauge) => ({
    label: gauge.label,
    percent: gauge.percent,
    fraction: { key: gauge.counted, params: { done: gauge.done, count: gauge.total } },
    tier: tierOf(gauge.percent),
    section: gauge.section ?? null,
    explanation: gauge.explanation,
    go: gauge.section === undefined ? null : GO_TO_SECTION[gauge.section],
    none: gauge.none ?? null,
    breakdown: gauge.breakdown ?? null,
  }));
}
