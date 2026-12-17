import type { Execution } from '../../../../../../model/facts/run/execution';
import { homeTracks, shownTracks, uncoveredCases, type Track } from './home-tracks';
import type { HttpCoverage } from '../../../../../../model/judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { testGapReasonsOf, type TestGapReason } from '../../../../../../model/judgements/project/migration/test-gap-reasons';
import { testGapText } from './test-gap-text';
import { scenariosToMigrate } from '../../../../../../model/judgements/project/migration/scenarios-to-migrate';
import { missingSources, type ReportSource, type SourcesReading } from './missing-sources';
import type { CoverageScore } from '../../../../../../model/judgements/project/synthesis';
import type { UseCaseHoles } from '../../../../../../model/judgements/project/migration/use-case-holes';
import type { WayCoverage } from '../../../../../../model/judgements/project/coverage/way-coverage';
import { failingWaysOf, unprovenWaysOf } from '../../../../../../model/judgements/project/coverage/way-judgements';
import type { BlindSource, HomeBlindView, HomeTracksView, TrackCard } from './home-guidance-view';
import { catalogText } from '../../../../../../support/view-text';
import { guidanceText } from '../../../shared/guidance/guidance-sheet-view';
import { uncalledNoteOf } from '../sections/home-sections';

export interface HomeTracksFacts {
  readonly synthesis: { readonly score?: CoverageScore; readonly onlyNominal?: number };
  readonly http?: HttpCoverage | null;
  readonly incompleteness?: Incompleteness | null;
  readonly execution: Execution | null;
  readonly ways?: readonly WayCoverage[];
  readonly ofThePlayedPart?: boolean;
}

const SHOWN_SOURCES = 3;

export function homeBlindOf(facts: SourcesReading): HomeBlindView | null {
  const missing = missingSources(facts).map(blindSourceOf);
  if (missing.length === 0) return null;
  const folded = missing.slice(SHOWN_SOURCES);
  return {
    head: catalogText('blind.head', { count: missing.length }),
    shown: missing.slice(0, SHOWN_SOURCES),
    folded,
    more: folded.length > 0 ? catalogText('blind.more', { count: folded.length }) : null,
  };
}

const blindSourceOf = (source: ReportSource): BlindSource => ({
  source,
  what: catalogText(`blind.${source}.what`),
  effect: catalogText(`blind.${source}.effect`),
  fix: catalogText(`blind.${source}.fix`),
});

export function homeTracksOf(facts: HomeTracksFacts, holes: readonly UseCaseHoles[]): HomeTracksView {
  const { synthesis, http, incompleteness, execution, ways = [] } = facts;
  const testGaps = testGapReasonsOf(holes, incompleteness?.counts);
  const cards = homeTracks({
    broken: failingWaysOf(ways).length,
    migrationBroken: execution?.migration?.regressions.length ?? 0,
    divergent: execution?.matrix?.divergent.length ?? 0,
    cases: uncoveredCases(synthesis.score),
    holes: testGaps[0]?.count ?? 0,
    routes: http === null || http === undefined ? 0 : http.untested.length,
    incomplete: incompleteness === undefined || incompleteness === null ? 0 : scenariosToMigrate(incompleteness).count,
    shallow: synthesis.onlyNominal ?? 0,
    unplayed: unprovenWaysOf(ways, execution !== null).length,
    migrationReady: execution?.migration?.ready.length ?? 0,
  }).map((track) => cardOf(track, facts, testGaps));
  const { shown: first, folded } = shownTracks(cards);
  return {
    count: cards.length > 0 ? catalogText('cta.count', { count: cards.length }) : null,
    none: cards.length > 0 ? null : noneOf(execution),
    shown: first,
    folded,
    more: folded.length > 0 ? catalogText('cta.more', { count: folded.length }) : null,
  };
}

// A run that played no scenario measured nothing, as no run at all.
function noneOf(execution: Execution | null): HomeTracksView['none'] {
  const measured = execution !== null && Object.keys(execution.byScenario).length > 0;
  return { text: catalogText(measured ? 'cta.none' : 'cta.noneWithoutRun'), measured };
}

function cardOf({ kind, n, defect }: Track, { http, incompleteness, execution, ofThePlayedPart }: HomeTracksFacts, testGaps: readonly TestGapReason[]): TrackCard {
  const [main, ...others] = kind === 'holes' ? testGaps : [];
  const sheet = main?.kind ?? kind;
  const unmeasured = kind === 'routes' && http !== null && http !== undefined && http.calls === undefined;
  return {
    kind,
    n,
    defect,
    verb: catalogText(`cta.${kind}.verb`),
    unit: guidanceText(sheet, 'unit', { count: n }),
    sentence: guidanceText(sheet, 'sentence', kind === 'incomplete' ? { count: n, total: incompleteness?.total ?? 0 } : { count: n }),
    note: unmeasured ? catalogText(uncalledNoteOf(execution !== null, ofThePlayedPart === true)) : null,
    sheet,
    others: others.map(testGapText),
  };
}
