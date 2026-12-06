import { coveragePlane } from './coverage-plane';
import { coverageTier } from '../coverage-tier';
import type { Execution } from '../../../../../../model/facts/run/execution';
import type { DomainCoverage as DomainRoutes, HttpCoverage } from '../../../../../../model/judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { scenariosToMigrate } from '../../../../../../model/judgements/project/migration/scenarios-to-migrate';
import type { Quality } from '../../../../../../model/judgements/project/migration/quality';
import type { CoverageScore, DomainCoverage as DomainCases } from '../../../../../../model/judgements/project/synthesis';
import type { GaugeExplanation, HomeExplanationsView, OutsideThePlane, PlaneDetail, PlaneView, QualityExplanation, SemanticExplanation } from './home-explanations-view';
import { catalogText } from '../../../../../../support/view-text';

export interface HomeExplanationsFacts {
  readonly project: string | null;
  readonly synthesis: { readonly score?: CoverageScore; readonly domains?: readonly DomainCases[] };
  readonly http?: HttpCoverage | null;
  readonly domainCoverage: Pick<DomainRoutes, 'perDomain' | 'routesOutsideDomains'> | null;
  readonly scenariosWithOneAct: readonly { readonly domain: string }[];
  readonly incompleteness?: Incompleteness | null;
  readonly execution: Execution | null;
  readonly quality?: Quality | null;
  /** The figures count the use cases a run of a part chosen by hand played: the plane, which sets the domains of the whole suite side by side, is not drawn. */
  readonly ofThePlayedPart?: boolean;
}

export function homeExplanationsOf(facts: HomeExplanationsFacts): HomeExplanationsView {
  const plane = planeOf(facts);
  return {
    cases: casesExplained(facts, plane !== null),
    routes: facts.http === null || facts.http === undefined ? null : { definition: [catalogText('home.exp.routes', { detail: catalogText('home.exp.routesDetail', { covered: facts.http.covered, total: facts.http.total }) })], reading: plane === null ? null : catalogText('home.plane.readRoutes') },
    semantic: semanticExplained(facts.incompleteness),
    quality: qualityExplained(facts.quality),
    plane,
  };
}

function casesExplained({ synthesis: { score }, execution }: HomeExplanationsFacts, withPlane: boolean): GaugeExplanation | null {
  if (score === undefined) return null;
  return {
    definition: [
      catalogText('home.exp.cases', { detail: catalogText('home.exp.casesDetail', { covered: score.coveredCases, total: score.totalCases }) }),
      ...(score.events > 0 ? [catalogText('home.exp.casesEvents')] : []),
      ...(execution === null ? [] : [catalogText('home.exp.casesProven')]),
    ],
    reading: withPlane ? catalogText('home.plane.readCases') : null,
  };
}

function semanticExplained(incompleteness: Incompleteness | null | undefined): SemanticExplanation | null {
  if (incompleteness === undefined || incompleteness === null) return null;
  const toMigrate = scenariosToMigrate(incompleteness).count;
  return { definition: catalogText('home.exp.complete'), toMigrate: toMigrate > 0 ? catalogText('home.exp.completeGo', { count: toMigrate }) : null };
}

function qualityExplained(quality: Quality | null | undefined): QualityExplanation | null {
  if (quality === undefined || quality === null) return null;
  return {
    definition: [catalogText('home.exp.quality'), ...(quality.withoutModel > 0 ? [catalogText('home.exp.withoutModel', { count: quality.withoutModel })] : [])],
    byDomain: [...quality.byDomain].sort((worse, better) => worse.percent - better.percent).map(({ domain, percent }) => ({ domain, percent, tier: coverageTier(percent) })),
  };
}

const OUTSIDE_REASONS: readonly OutsideThePlane['reason'][] = ['withoutUseCase', 'withoutRoute', 'withNeither'];

function planeOf({ synthesis: { score, domains = [] }, http, domainCoverage, scenariosWithOneAct, ofThePlayedPart }: HomeExplanationsFacts): PlaneView | null {
  if (http === null || http === undefined || score === undefined || ofThePlayedPart === true) return null;
  const plane = coveragePlane(
    domainCoverage === null ? [] : domainCoverage.perDomain,
    domains,
    { breadth: http.percent, depth: score.percent, routes: { covered: http.covered, total: http.total }, cases: { covered: score.coveredCases, total: score.totalCases } },
    scenariosWithOneAct.map((scenario) => scenario.domain),
    domainCoverage?.routesOutsideDomains,
  );
  const detailOf = (at: { readonly routes: { readonly covered: number; readonly total: number }; readonly cases: { readonly covered: number; readonly total: number } }): PlaneDetail => ({
    routes: catalogText('home.stat.routesFraction', { covered: at.routes.covered, total: at.routes.total }),
    cases: catalogText('home.stat.casesFraction', { covered: at.cases.covered, total: at.cases.total }),
  });
  return {
    points: plane.points.map((point) => ({ ...point, detail: detailOf(point) })),
    project: { ...plane.project, detail: detailOf(plane.project) },
    outside: OUTSIDE_REASONS.flatMap((reason) => (plane[reason].length > 0 ? [{ reason, domains: plane[reason] }] : [])),
    routesOutsideDomains: plane.routesOutsideDomains > 0 ? catalogText('home.plane.routesOutsideDomains', { count: plane.routesOutsideDomains }) : null,
  };
}
