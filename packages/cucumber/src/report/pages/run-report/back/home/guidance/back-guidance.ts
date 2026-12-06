import type { WayCoverage } from '../../../../../../model/judgements/project/coverage/way-coverage';
import { failingWaysOf, unprovenWaysOf } from '../../../../../../model/judgements/project/coverage/way-judgements';
import type { MigrationProgress } from '../../../../../../model/judgements/project/migration/migration';
import { withWays } from '../../../../../../configuration/project/variant-names';
import type { Incompleteness, IncompletenessKind, ScenarioProblem } from '../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { isTestGapReason, testGapReasonsOf, type TestGapReasonKind } from '../../../../../../model/judgements/project/migration/test-gap-reasons';
import { testGapText } from './test-gap-text';
import type { ScenariosToMigrate } from '../../../../../../model/judgements/project/migration/scenarios-to-migrate';
import type { StackMatrix } from '../../../../../../model/judgements/project/run/stack-matrix';
import { catalogText, listed, type CatalogText } from '../../../../../../support/view-text';
import { failingWayItem, unprovenWayItem, unprovenWaysTexts } from '../../../shared/guidance/way-items';
import { guidanceText, type GuidanceItem, type GuidanceSheetView } from '../../../shared/guidance/guidance-sheet-view';
import type { TrackKind } from './home-tracks';
import type { EntryCases } from '../../../../../../model/judgements/project/synthesis';

/** What the sheets of a back's ways forward read: the lists behind each count, and how to name a scenario. */
export interface BackGuidanceReading {
  readonly ways: readonly WayCoverage[];
  readonly executed: boolean;
  readonly playedOutsideRun: boolean;
  readonly migration: Pick<MigrationProgress, 'tags' | 'stack' | 'regressions' | 'ready'> | null;
  readonly matrix: Pick<StackMatrix, 'stacks' | 'scenarios' | 'divergent'> | null;
  readonly unwrittenCases: readonly EntryCases[];
  readonly holes: readonly { readonly action: string; readonly gaps: readonly { readonly system: string }[] }[];
  readonly incompleteness: Pick<Incompleteness, 'counts' | 'scenarios'> | null;
  readonly untestedRoutes: readonly { readonly method: string; readonly path: string }[];
  readonly toMigrate: Pick<ScenariosToMigrate, 'byReason'> | null;
  readonly onlyNominal: readonly string[];
  readonly scenarioName: (key: string) => string;
}

/** The ways forward whose section says more than the sheet's items: the overlays and the sections listing them whole. */
const LEADS_ON: readonly TrackKind[] = ['holes', 'incomplete', 'routes', 'divergent'];

export function backGuidanceSheetOf(kind: string, reading: BackGuidanceReading): GuidanceSheetView {
  return {
    title: titleOf(kind),
    explanation: guidanceText(kind, 'explanation'),
    resolution: guidanceText(kind, 'resolution'),
    ...(kind === 'unplayed' ? unprovenWaysTexts(reading.playedOutsideRun) : null),
    items: itemsOf(kind, reading),
    go: destinationOf(kind),
    others: otherTestGapsOf(kind, reading),
  };
}

const isScenarioGap = (kind: string): kind is Exclude<TestGapReasonKind, 'holes'> => kind !== 'holes' && isTestGapReason(kind);

function titleOf(kind: string): CatalogText {
  return { key: isScenarioGap(kind) ? `incomplete.kind.${kind}` : `cta.${kind}.verb` } as CatalogText;
}

function destinationOf(kind: string): GuidanceSheetView['go'] {
  if (isScenarioGap(kind)) return { label: catalogText('cta.incomplete.go'), to: { kind: 'incomplete', problem: kind } };
  return LEADS_ON.includes(kind as TrackKind) ? { label: { key: `cta.${kind}.go` } as CatalogText, to: { kind: 'track', track: kind } } : null;
}

function otherTestGapsOf(kind: string, { holes, incompleteness }: BackGuidanceReading): NonNullable<GuidanceSheetView['others']> {
  if (!isTestGapReason(kind)) return [];
  return testGapReasonsOf(holes, incompleteness?.counts).filter((reason) => reason.kind !== kind).map((reason) => ({ label: testGapText(reason), sheet: reason.kind }));
}

function itemsOf(kind: string, reading: BackGuidanceReading): GuidanceItem[] {
  const scenario = (key: string, detail: GuidanceItem['detail']): GuidanceItem => ({ label: reading.scenarioName(key), detail, opens: { kind: 'scenario', key, way: '' } });
  const useCase = (name: string, detail: GuidanceItem['detail']): GuidanceItem => ({ label: name, detail, opens: { kind: 'useCase', name } });
  if (isScenarioGap(kind)) return scenarioGapItems(kind, reading);
  switch (kind) {
    case 'broken':
      return failingWaysOf(reading.ways).map(failingWayItem);
    case 'unplayed':
      return unprovenWaysOf(reading.ways, reading.executed).map((way) => unprovenWayItem(way, reading.playedOutsideRun));
    case 'migrationBroken':
      return (reading.migration?.regressions ?? []).map((key) => scenario(key, reading.migration?.stack ?? null));
    case 'migrationReady':
      return (reading.migration?.ready ?? []).map((key) => scenario(key, reading.migration?.tags ?? null));
    case 'divergent': {
      const matrix = reading.matrix;
      if (matrix === null) return [];
      return matrix.divergent.map((key) =>
        scenario(
          key,
          listed(
            matrix.stacks.flatMap((stack) => {
              const status = matrix.scenarios[key]?.[stack];
              return status === undefined ? [] : [catalogText('guide.divergent.onStack', { stack, status: { key: `status.${status}` } as CatalogText })];
            }),
            'comma',
          ),
        ),
      );
    }
    case 'cases':
      return reading.unwrittenCases.map((each) => useCase(each.useCase, listed(unwrittenCasesTexts(each), 'comma')));
    case 'shallow':
      return reading.onlyNominal.map((name) => useCase(name, null));
    case 'holes':
      return reading.holes.map((each) => useCase(each.action, listed(each.gaps.map((gap) => gap.system), 'comma')));
    case 'routes':
      return reading.untestedRoutes.map((route) => ({ label: `${route.method} ${route.path}`, detail: null, opens: null }));
    case 'incomplete':
      return (reading.toMigrate?.byReason ?? []).map((each) => ({ label: catalogText(`guide.incomplete.reason.${each.reason}` as CatalogText['key']), detail: String(each.count), opens: null }));
    default:
      return [];
  }
}

function scenarioGapItems(kind: IncompletenessKind, { incompleteness, ways, scenarioName }: BackGuidanceReading): GuidanceItem[] {
  return (incompleteness?.scenarios ?? []).flatMap(({ key, problems }) => {
    const found = problems.filter((problem) => problem.kind === kind);
    if (found.length === 0) return [];
    const named = [...new Set(found.map((problem) => withWays(problem.detail ?? '', problem.ways)))];
    return [{ label: scenarioName(key), detail: listed(named, 'comma'), opens: { kind: 'scenario', key, way: wayShowing(found, ways) } }];
  });
}

// The scenario itself is its default way: another is named only when the gap did not show in the default one.
function wayShowing(found: readonly ScenarioProblem[], ways: readonly WayCoverage[]): string {
  const others = new Set(ways.flatMap((step) => step.ways.filter((way) => !way.isDefault).map((way) => way.way)));
  const showing = found.flatMap((problem) => problem.ways ?? ['']);
  return showing.every((way) => others.has(way)) ? (showing[0] ?? '') : '';
}

function unwrittenCasesTexts(each: EntryCases): CatalogText[] {
  const cases = each.cases.map((kase) => ({ key: `case.${kase}` }) as CatalogText);
  return each.trigger === undefined ? cases : [...cases, catalogText('guide.cases.byTrigger', { trigger: each.trigger })];
}
