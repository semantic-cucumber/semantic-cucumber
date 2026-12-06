import type { PlayedPart, CountedRoutes } from './played-part';
import type { Synthesis } from '../synthesis';
import { interruptionOf, type PlayedGlimpse } from './played-scenarios';

/** What a page or the console counts its coverage on; the routes and their domains are null or absent without an inventory. */
export interface CoverageSource<Shown, Routes, DomainRoutes, UseCase> {
  readonly synthesis: Shown;
  readonly http: Routes;
  readonly domainCoverage: DomainRoutes;
  readonly actions: readonly UseCase[];
  readonly playedPart?: PlayedPart;
}

export interface CoverageShown<Shown, Routes, DomainRoutes, UseCase> {
  /** Whether the figures stand for the use cases the run played, not for the whole suite. */
  readonly ofThePlayedPart: boolean;
  readonly synthesis: Shown | Synthesis;
  readonly http: Routes;
  readonly domainCoverage: DomainRoutes;
  /** The use cases the figures count. */
  readonly actions: readonly UseCase[];
}

/**
 * The one place that decides which coverage is shown: that of the use cases played after a run of a part chosen by
 * hand, that of the whole suite otherwise. Every page and the console ask it, so that none counts on another base.
 * Of the routes, the part replaces what is counted; what the suite leaves without a use case stays, and the calls a
 * partial run saw say nothing of the routes it did not reach.
 */
export function coverageShownOf<Shown, Routes extends object | null | undefined, DomainRoutes extends object | null | undefined, UseCase extends { readonly name: string }>(
  model: CoverageSource<Shown, Routes, DomainRoutes, UseCase>,
): CoverageShown<Shown, Routes, DomainRoutes, UseCase> {
  const part = model.playedPart;
  if (part === undefined) return { ofThePlayedPart: false, synthesis: model.synthesis, http: model.http, domainCoverage: model.domainCoverage, actions: model.actions };
  const played = new Set(part.useCases);
  return {
    ofThePlayedPart: true,
    synthesis: part.synthesis,
    http: countedOnThePart(model.http, part.http),
    domainCoverage: part.routesByDomain === null || !model.domainCoverage ? model.domainCoverage : { ...model.domainCoverage, perDomain: part.routesByDomain },
    actions: model.actions.filter((action) => played.has(action.name)),
  };
}

/**
 * Whether what a front measures across its whole suite is left to a complete run: the actions touched, the use of its
 * elements, the rights and the checks. A part of the suite, chosen by hand or the one Cucumber started before it
 * stopped, crosses fewer screens, and would tell them wrong. A narrower stack plays every scenario.
 */
export function measuresOfTheSuiteLeftOut(model: { readonly playedPart?: unknown } & PlayedGlimpse): boolean {
  return model.playedPart !== undefined || interruptionOf(model) !== undefined;
}

export function actionCoverageShownOf<Coverage>(model: { readonly playedPart?: unknown; readonly actionCoverage?: Coverage | null } & PlayedGlimpse): Coverage | undefined {
  return measuresOfTheSuiteLeftOut(model) ? undefined : (model.actionCoverage ?? undefined);
}

function countedOnThePart<Routes extends object | null | undefined>(whole: Routes, part: CountedRoutes | null): Routes {
  if (!whole || part === null) return whole;
  const { calls: _calls, ...inventory } = whole as Routes & { readonly calls?: unknown };
  return { ...inventory, ...part } as unknown as Routes;
}
