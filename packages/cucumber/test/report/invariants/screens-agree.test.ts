import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import type { CheckResult } from '../../../src/model/check';
import { scenarioTally } from '../../../src/model/facts/run/execution';
import { writeRunFile } from '../../../src/model/facts/run/run-file';
import { checkNotes } from '../../../src/entry-points/cli/check/check-notes';
import { homeViewOf } from '../../../src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../../src/report/pages/run-report/document/upgraded-model';
import { incompleteInputOf, incompleteListOf, type IncompleteScreenState } from '../../../src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-list';
import { declaredUseCasesOf, scenarioTreeScreenOf, withTreeGroups } from '../../../src/report/pages/run-report/back/explorer/screens/scenario/tree/scenario-tree';
import { boxContextOf, runOfScenario, type BoxModel } from '../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-reading';
import { boxStageOf, type BoxScenario } from '../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';
import { outcomeCodeOf } from '../../../src/report/pages/run-report/back/explorer/screens/use-cases/list/use-case-view';
import { returnArrowOf, sequenceScreenOf } from '../../../src/report/pages/run-report/back/explorer/screens/scenario/sequence/sequence-screen-view';
import { effectLabelSaidOf, statusSaidOf, systemTypeSaidOf } from '../../../src/report/ui/text/case-labels';
import { readableLabel } from '../../../src/report/ui/text/labels';
import { translatorOf } from '../../../src/report/shell/start/page-context';
import { boxSceneScreenOf } from '../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-scene-screen';
import { runKeyOf } from '../../../src/vocabulary/scenario-identity';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { glanceOf } from '../../../src/model/judgements/project/project-glance';
import { isOutageOwed } from '../../../src/model/dependencies/dependency-outage';
import { everyBenchModel, oneScenarioGettingAnUnexpectedCode, UNEXPECTED_CODE_SCENARIO, withScenarioStatus, type BenchModel } from './bench-models';
import { useCaseSheetOf } from '../../../src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet';

const MODELS = everyBenchModel();
const MIGRATING = MODELS.filter(({ model }) => model.incompleteness !== undefined && model.incompleteness !== null);
const PLAYED = MODELS.filter(({ runs }) => runs.length > 0);

const translate = createTranslator(CATALOGS.en, 'en');

const TREE_LABELS = { readableLabel, statusOf: () => undefined, statusSaid: statusSaidOf, say: translatorOf(translate as never, 'en') };

/** The scenarios under each label of the tree, every node unfolded, as the reader sees them. */
function scenariosByLabelInTheTree(model: ReportModel): Map<string, Set<string>> {
  const scenarios = withTreeGroups(model.scenarios.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })), model);
  const screenOpenOn = (open: readonly string[]) =>
    scenarioTreeScreenOf(scenarios, declaredUseCasesOf(model.actions ?? []), { text: '', actor: '', status: '', open, current: null }, TREE_LABELS);
  const domains = screenOpenOn([]).domains.map((domain) => domain.node);
  const nodes = screenOpenOn(domains).domains.flatMap((domain) => (domain.useCases ?? []).map((node) => node.node));
  const byLabel = new Map<string, Set<string>>();
  for (const node of screenOpenOn([...domains, ...nodes]).domains.flatMap((domain) => domain.useCases ?? [])) {
    const label = TREE_LABELS.say(node.label);
    const keys = byLabel.get(label) ?? new Set<string>();
    for (const scenario of node.scenarios ?? []) keys.add(scenario.key);
    byLabel.set(label, keys);
  }
  return byLabel;
}

function scenariosOfTheIncompleteView(model: ReportModel, kind: string): string[] {
  return (model.incompleteness?.scenarios ?? []).filter((scenario) => scenario.problems.some((problem) => problem.kind === kind)).map((scenario) => scenario.key).sort();
}

function toMigrateOnTheHome(model: ReportModel): number {
  const toMigrate = homeViewOf(upgradedModelOf(model)).explanations.semantic?.toMigrate;
  return toMigrate === null || toMigrate === undefined ? 0 : Number(toMigrate.params?.count);
}

function incompleteListFiltered(model: ReportModel, state: Pick<IncompleteScreenState, 'family' | 'kind'>) {
  return incompleteListOf(incompleteInputOf(model), { ...state, order: 'problemsDesc' });
}

function toMigrateOnTheHomeCard(model: ReportModel): number {
  const tracks = homeViewOf(upgradedModelOf(model)).tracks;
  return [...tracks.shown, ...tracks.folded].find((card) => card.kind === 'incomplete')?.n ?? 0;
}

function toMigrateOnTheFilterTheButtonOpens(model: ReportModel): number {
  return incompleteListFiltered(model, { family: 'outOfCoverage', kind: '' }).families.find((filter) => filter.family === 'outOfCoverage')?.count ?? 0;
}

function scenariosListedByTheToMigrateButton(model: ReportModel): number {
  return incompleteListFiltered(model, { family: 'outOfCoverage', kind: '' }).groups.reduce((sum, group) => sum + group.rows.length, 0);
}

function toMigrateSaidByCheck({ facts, runs }: BenchModel): { count: number; reasons: number } {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'screens-agree-'));
  const runFile = path.join(folder, 'run.json');
  writeRunFile(runFile, runs);
  try {
    const toMigrate = checkNotes(facts.analysis as unknown as CheckResult, { runFile, locale: 'en' }, translate).toMigrate;
    return { count: toMigrate?.count ?? 0, reasons: (toMigrate?.byReason ?? []).reduce((sum, { count }) => sum + count, 0) };
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function lastRunTile(model: ReportModel) {
  const gauge = homeViewOf(upgradedModelOf(model)).header.gauges.find((shown) => shown.kind === 'lastRun');
  const run = gauge !== undefined && 'run' in gauge ? gauge.run : null;
  return run === null ? null : { passed: run.passed, total: run.total, endedAt: run.endedAt };
}

function passedInTheDetails(model: ReportModel): string | null {
  return homeViewOf(upgradedModelOf(model)).details.passed?.value ?? null;
}

function lastRunOnTheProjectPage(model: ReportModel) {
  const run = glanceOf(model as never, new Date()).run;
  return run === undefined ? null : { passed: run.passed, total: run.total };
}

function verdictOfTheConsole({ runs }: BenchModel) {
  const tally = scenarioTally(runs);
  const ends = runs.flatMap((run) => (run.endedAt === undefined ? [] : [run.endedAt]));
  return { passed: tally.passed, total: tally.total, endedAt: ends.length === 0 ? null : Math.max(...ends) };
}

function systemsTheRunSawMove(model: ReportModel, scenario: ReportModel['scenarios'][number]): string[] {
  const run = model.execution?.byScenario[runKeyOf(scenario)];
  return [...(run?.silentEffects ?? []), ...(run?.effectsWhileNotMigrated ?? [])].map((effect) => effect.system);
}

function boxModelOf(model: ReportModel): BoxModel {
  return { ...model, project: model.project ?? undefined };
}

function boxStageIn(model: ReportModel, scenario: ReportModel['scenarios'][number]) {
  const box = scenario as unknown as BoxScenario;
  const read = boxModelOf(model);
  return boxStageOf(box, runOfScenario(box, read), boxContextOf(read, read, true));
}

// A move no step checked is drawn on a tile of its own, or on the tile of the output it makes, which then cannot say it checked.
function boxShowsMoving(model: ReportModel, scenario: ReportModel['scenarios'][number], system: string): boolean {
  return boxStageIn(model, scenario).outputs.some(
    (tile) =>
      tile.kind !== 'absence' &&
      (tile.system === system || (tile.state !== 'plain' && (tile.payloads ?? []).some((payload) => (payload as { readonly system?: string }).system === system))),
  );
}

function movesTheBoxLeavesOut(model: ReportModel): string[] {
  return model.scenarios.flatMap((scenario) =>
    systemsTheRunSawMove(model, scenario)
      .filter((system) => !boxShowsMoving(model, scenario, system))
      .map((system) => `${scenario.scenario} (${system})`),
  );
}

function outcomeCodesOfTheBench(): string[] {
  return [...new Set(MODELS.flatMap(({ model }) => model.scenarios.flatMap((scenario) => scenario.outcomes)))].sort();
}

const TONES_SAYING_NO_FAILURE: readonly (string | null | undefined)[] = ['ok', 'neutral', 'caution', null];
const isFailureTone = (tone: string | null | undefined): boolean => !TONES_SAYING_NO_FAILURE.includes(tone);

function shownAsFailure(code: string) {
  const scenario = MODELS.flatMap(({ model }) => model.scenarios.map((each) => ({ model, scenario: each }))).find(({ scenario: each }) => each.outcomes.includes(code))!;
  const boxTone = boxStageIn(scenario.model, scenario.scenario).outcomes.find((outcome) => outcome.code === code)?.tone;
  return {
    useCaseList: isFailureTone(outcomeCodeOf(code).tone),
    box: isFailureTone(boxTone),
    sequence: isFailureTone(returnArrowOf({ label: '', answered: Number(code), detail: { kind: 'entry', request: 0 } }).tone),
  };
}

const DISAGREEMENTS_STILL_TO_FIX: Readonly<Record<'O6' | 'O7' | 'O112' | 'O1' | 'O50' | 'C1' | 'G1', readonly string[]>> = {
  G1: [],
  O6: [],
  O7: [],
  O112: [],
  O1: [],
  O50: [],
  C1: [],
};

type Case<Subject> = readonly [string, Subject];

function casesOf<Subject>(invariant: keyof typeof DISAGREEMENTS_STILL_TO_FIX, cases: readonly Case<Subject>[]) {
  const stillToFix = DISAGREEMENTS_STILL_TO_FIX[invariant];
  return {
    agreeing: cases.filter(([name]) => !stillToFix.includes(name)),
    disagreeing: cases.filter(([name]) => stillToFix.includes(name)),
  };
}

function checkEachCase<Subject>(invariant: keyof typeof DISAGREEMENTS_STILL_TO_FIX, cases: readonly Case<Subject>[], check: (subject: Subject) => void): void {
  const { agreeing, disagreeing } = casesOf(invariant, cases);
  if (agreeing.length > 0) it.each(agreeing)('%s agrees', (_name, subject) => check(subject));
  if (disagreeing.length > 0) it.fails.each(disagreeing)('%s still disagrees, until its fix removes it from the list', (_name, subject) => check(subject));
}

const benchCases = (models: readonly BenchModel[]): Case<BenchModel>[] => models.map((bench) => [bench.name, bench]);

type GridCell = { readonly state: string; readonly text?: { readonly key?: string } | null; readonly hint?: { readonly key?: string } | null };

// The grid and the sheet read one judgement of a case: each state of a cell of the grid is the status the sheet gives
// the same case, an unproven or unowed cell telling by its text whether its scenario failed or was not played, a case
// with no object telling by its hint why, and an empty cell standing for a case the sheet has no row for.
function sheetStatusOfACell(cell: GridCell): string {
  const failed = cell.text?.key === 'home.matrix.unowedFailed';
  if (cell.state === 'covered') return 'covered';
  if (cell.state === 'uncovered') return 'untested';
  if (cell.state === 'unproven') return failed ? 'failed' : 'notPlayed';
  if (cell.state === 'notOwed') return cell.text?.key === 'action.observed' ? 'observed' : failed ? 'failed' : 'notPlayed';
  if (cell.hint?.key === 'case.notApplicable') return 'notApplicableNotFound';
  return cell.hint?.key === 'case.notApplicableAccessHint' ? 'notApplicableAccess' : 'no row';
}

function gridCellsTheSheetContradicts(frozen: ReportModel): string[] {
  const model = upgradedModelOf(frozen);
  const contradicted: string[] = [];
  for (const domain of homeViewOf(model).domains.rows) {
    if (domain.matrix.state !== 'tables') continue;
    for (const table of domain.matrix.tables) {
      for (const row of table.rows) {
        const [useCaseName, trigger] = row.name.split(' · ');
        const action = (model.actions ?? []).find((each) => each.name === useCaseName) ?? (model.actions ?? []).find((each) => each.name === row.name)!;
        const sheetCases = useCaseSheetOf(action, model).cases;
        const eventRows = (action.eventCases ?? []).filter((each) => each.expected || each.covered);
        const callCases = sheetCases.slice(0, action.cases.length).map((shown, index) => ({ ...shown, trigger: action.cases[index]!.trigger, expected: action.cases[index]!.expected }));
        const eventCases = sheetCases.slice(action.cases.length, action.cases.length + eventRows.length).map((shown, index) => ({ ...shown, trigger: undefined, expected: eventRows[index]!.expected }));
        const candidates = table.head.key === 'home.matrix.useCaseByEvent' ? eventCases : callCases.filter((shown) => trigger === undefined || shown.trigger === trigger);
        table.columns.forEach((column, index) => {
          const kind = (column.key ?? '').replace(/^case\./, '');
          const status = candidates.find((shown) => shown.kind === kind && shown.expected)?.status ?? 'no row';
          const cell = row.cells[index]! as GridCell;
          if (sheetStatusOfACell(cell) !== status) contradicted.push(`${row.name} · ${kind}: grid ${cell.state}, sheet ${status}`);
        });
      }
    }
  }
  return contradicted;
}

const unprovenCellsOf = (model: ReportModel): number =>
  homeViewOf(upgradedModelOf(model)).domains.rows.flatMap((domain) => (domain.matrix.state === 'tables' ? domain.matrix.tables : [])).flatMap((table) => table.rows).flatMap((row) => row.cells).filter((cell) => cell.state === 'unproven').length;

// Each played bench with a scenario of a use case failed, a state its green run never shows: kept only where the failure
// leaves a case unproven on the grid, the others reading as their green run does.
function withAFailedScenario(benches: readonly BenchModel[]): Case<BenchModel>[] {
  return benches.flatMap((bench) => {
    const playing = bench.model.scenarios.find((scenario) => (scenario.actions ?? []).length > 0);
    if (playing === undefined) return [];
    const failed = withScenarioStatus(bench, { feature: playing.feature, line: playing.line }, 'failed');
    return unprovenCellsOf(failed.model) > unprovenCellsOf(bench.model) ? [[`${bench.name}, ${playing.scenario} failed`, failed] as const] : [];
  });
}

/** The reactions whose checklist owes an input down while their dependencies owe no outage, or the reverse. */
function reactionsWhoseDependenciesContradictTheirChecklist({ model }: BenchModel): void {
  const contradicting = (model.actions ?? [])
    .filter((action) => action.eventCases !== undefined)
    .filter((action) => {
      const owedByTheChecklist = action.eventCases!.some((entry) => entry.kind === 'inputDown' && entry.expected);
      const owedByTheDependencies = action.dependencies.some(isOutageOwed);
      return owedByTheChecklist !== owedByTheDependencies;
    })
    .map((action) => action.name);
  expect(contradicting).toEqual([]);
}

// A label both screens show lists the same scenarios on both, and the tree leaves no scenario out.
function treeAgreesWithTheIncompleteView({ model }: BenchModel): void {
  const tree = scenariosByLabelInTheTree(model);
  const shared = ['noUseCase', 'undefinedStep'].map((kind) => {
    const label = translate(`incomplete.kind.${kind}` as never);
    return { label, tree: [...(tree.get(label) ?? [])].sort(), incompleteView: scenariosOfTheIncompleteView(model, kind) };
  });
  for (const { label, tree: inTree, incompleteView } of shared) expect(inTree, `O6 · « ${label} »`).toEqual(incompleteView);
  const placed = new Set([...tree.values()].flatMap((keys) => [...keys]));
  expect(model.scenarios.map(runKeyOf).filter((key) => !placed.has(key)), 'O6 · scenarios missing from the tree').toEqual([]);
}

function oneNumberToMigrate(bench: BenchModel): void {
  const check = toMigrateSaidByCheck(bench);
  const counts = {
    home: toMigrateOnTheHome(bench.model),
    homeCard: toMigrateOnTheHomeCard(bench.model),
    filter: toMigrateOnTheFilterTheButtonOpens(bench.model),
    buttonList: scenariosListedByTheToMigrateButton(bench.model),
    check: check.count,
    checkReasons: check.reasons,
  };
  const home = counts.home;
  expect(counts, `O7 · scenarios to migrate: ${JSON.stringify(counts)}`).toEqual({ home, homeCard: home, filter: home, buttonList: home, check: home, checkReasons: home });
}

function boxShowsEveryMove({ model }: BenchModel): void {
  const leftOut = movesTheBoxLeavesOut(model);
  expect(leftOut, `O112 · the run saw these move, their Box does not show it, or shows it checked: ${leftOut.join(', ')}`).toEqual([]);
}

function tileSaysWhatTheConsoleSaid(bench: BenchModel): void {
  const tile = lastRunTile(bench.model);
  const console = verdictOfTheConsole(bench);
  // The details give the passed scenarios only when the tile does not: a figure not shown contradicts nothing.
  const shown = { tile, details: passedInTheDetails(bench.model) ?? `${console.passed}/${console.total}`, projectPage: lastRunOnTheProjectPage(bench.model) };
  const said = { tile: console, details: `${console.passed}/${console.total}`, projectPage: { passed: console.passed, total: console.total } };
  expect(shown, `O1 · last run: ${JSON.stringify(shown)}, console ${JSON.stringify(console)}`).toEqual(said);
}

function failureOnNoScreen(code: string): void {
  const shown = shownAsFailure(code);
  expect(shown, `O50 · ${code}, expected by its scenario, as a failure: ${JSON.stringify(shown)}`).toEqual({ useCaseList: false, box: false, sequence: false });
}

const SCENE_LABELS = {
  readableLabel,
  pageLabel: (route: string) => route,
  statusSaid: statusSaidOf,
  typeSaid: systemTypeSaidOf,
  effectLabelSaid: effectLabelSaidOf,
  say: translatorOf(translate as never, 'en'),
};

function codeShownAsFailure(bench: BenchModel): { box: string[]; sequence: string[]; useCaseList: string[] } {
  const { model } = bench;
  const scenario = model.scenarios.find((each) => each.scenario === UNEXPECTED_CODE_SCENARIO)!;
  const run = model.execution?.byScenario[runKeyOf(scenario as unknown as BoxScenario)];
  const scene = boxSceneScreenOf(boxStageIn(model, scenario), run, 'failed', false, {}, SCENE_LABELS);
  const sequence = sequenceScreenOf(run as never, null, false);
  return {
    box: (scene.http?.codes ?? []).filter((code) => code.tone === 'failed').map((code) => code.code),
    sequence: sequence.kind === 'diagram' ? sequence.rows.filter((row) => row.label.tone === 'failed').map((row) => /\b\d{3}\b/.exec(row.label.text)?.[0] ?? row.label.text) : [],
    useCaseList: scenario.outcomes.filter((code) => isFailureTone(outcomeCodeOf(code).tone)),
  };
}

describe('the screens of a report agree with one another', () => {
  it('reads the bench in its current facts and the two states the bench never plays', () => {
    expect(MODELS.length).toBeGreaterThanOrEqual(12);
    expect(MODELS.every(({ facts }) => facts.run !== undefined)).toBe(true);
  });

  it('lists as still to fix only cases the bench plays', () => {
    const names = new Set([...MODELS.map(({ name }) => name), ...outcomeCodesOfTheBench()]);
    expect(Object.values(DISAGREEMENTS_STILL_TO_FIX).flat().filter((name) => !names.has(name))).toEqual([]);
  });

  describe('G1 · the grid of cases of the home gives each case the state the use case sheet gives it', () => {
    checkEachCase('G1', [...benchCases(MODELS), ...withAFailedScenario(PLAYED)], ({ model }) => expect(gridCellsTheSheetContradicts(model)).toEqual([]));
  });

  describe('O6 · the tree and the incomplete view count the same scenarios without use case', () => {
    checkEachCase('O6', benchCases(MIGRATING), treeAgreesWithTheIncompleteView);
  });

  // The title of the incomplete view counts the incomplete scenarios, test gaps included: another word, another number.
  describe('O7 · the home, its card, the list its button opens, its filter and check give one number to migrate', () => {
    checkEachCase('O7', benchCases(MIGRATING), oneNumberToMigrate);
  });

  describe('O112 · the Box of a scenario shows every system its run saw move', () => {
    checkEachCase('O112', benchCases(PLAYED), boxShowsEveryMove);
  });

  describe('O1 · the last run tile, the details and the project page say what the console said at the end of the run', () => {
    checkEachCase('O1', benchCases(PLAYED), tileSaysWhatTheConsoleSaid);
  });

  describe('O50 · the code an act got where its scenario expected another reads as the failure in the Box and the sequence, nowhere else', () => {
    it('agrees', () => {
      expect(codeShownAsFailure(oneScenarioGettingAnUnexpectedCode())).toEqual({ box: ['409'], sequence: ['409'], useCaseList: [] });
    });
  });

  describe('C1 · a reaction owes an input down exactly when one of its dependencies owes an outage', () => {
    checkEachCase('C1', benchCases(MODELS), reactionsWhoseDependenciesContradictTheirChecklist);
  });

  describe('O50 · an outcome its scenario expects reads as a failure on no screen', () => {
    checkEachCase('O50', outcomeCodesOfTheBench().map((code) => [code, code] as const), failureOnNoScreen);
  });
});
