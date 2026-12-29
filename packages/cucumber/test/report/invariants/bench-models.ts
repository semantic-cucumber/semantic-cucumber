import * as fs from 'node:fs';
import * as path from 'node:path';
import type { FrozenFacts } from '../../../src/model/facts/run/frozen-model';
import { modelOfFacts } from '../../../src/model/facts/run/frozen-model';
import { factsIn } from '../../../src/model/facts/run/persisted-model';
import type { ScenarioRun, SilentEffect } from '../../../src/model/facts/run/execution';
import { runFileOf, runsOf } from '../../../src/model/facts/run/run-file';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import type { ScenarioModel } from '../../../src/model/scenario-model';

const MODELS_FOLDER = path.join(__dirname, 'models');

export interface BenchModel {
  readonly name: string;
  readonly facts: FrozenFacts;
  readonly model: ReportModel;
  readonly runs: readonly ScenarioRun[];
}

export function benchModelOf(name: string, facts: FrozenFacts): BenchModel {
  return { name, facts, model: modelOfFacts(facts), runs: facts.run === undefined ? [] : runsOf(facts.run) };
}

export function frozenFactsNamed(file: string): FrozenFacts {
  return factsIn(JSON.parse(fs.readFileSync(path.join(MODELS_FOLDER, file), 'utf8')), file)!;
}

export function playedBenchModels(): BenchModel[] {
  return fs
    .readdirSync(MODELS_FOLDER)
    .filter((file) => file.endsWith('.model.json'))
    .sort()
    .map((file) => benchModelOf(file.replace('.model.json', ''), frozenFactsNamed(file)));
}

function withRuns(facts: FrozenFacts, runs: readonly ScenarioRun[]): FrozenFacts {
  return { ...facts, run: runFileOf(runs, facts.run?.assets) };
}

/** The bench model again, every run of one scenario, its replays with a way of doing included, given this status. */
export function withScenarioStatus(bench: BenchModel, scenario: { readonly feature: string; readonly line: number }, status: ScenarioRun['status']): BenchModel {
  // The analysis names a feature from the features folder, a run from the project: the end of the path is theirs both.
  const changed = bench.runs.map((run) => (run.feature.endsWith(scenario.feature) && run.line === scenario.line ? { ...run, status } : run));
  return benchModelOf(`${bench.name}, ${scenario.feature}:${scenario.line} ${status}`, withRuns(bench.facts, changed));
}

function stacksInOrder(runs: readonly ScenarioRun[]): string[] {
  return [...new Set(runs.flatMap((run) => (run.stack === undefined ? [] : [run.stack])))];
}

export const SECOND_STACK_FAILING = 'customers, the second stack failing one scenario';

export function secondStackFailingOneScenario(): BenchModel {
  const facts = frozenFactsNamed('demo-shop-customers.model.json');
  const runs = runsOf(facts.run!);
  const [, secondStack] = stacksInOrder(runs);
  const failing = runs.findIndex((run) => run.stack === secondStack && run.status === 'passed');
  const lastEnd = Math.max(...runs.map((run) => run.endedAt ?? 0));
  const changed = runs.map((run, index) => (index === failing ? { ...run, status: 'failed' as const, endedAt: lastEnd + 60_000 } : run));
  return benchModelOf(SECOND_STACK_FAILING, withRuns(facts, changed));
}

/** orders, played on one stack, its first `count` scenarios turned failed. */
export function oneStackFailing(count: number): BenchModel {
  const facts = frozenFactsNamed('demo-shop-orders.model.json');
  const changed = runsOf(facts.run!).map((run, index) => (index < count ? { ...run, status: 'failed' as const } : run));
  return benchModelOf(`orders, ${count} scenarios failing on one stack`, withRuns(facts, changed));
}

export const UNEXPECTED_CODE_SCENARIO = 'The customer cancels their order, its stock goes back to inventory';

/** Orders, one scenario expecting 200 whose act got 409: the code it got, in its run and in its sequence. */
export function oneScenarioGettingAnUnexpectedCode(): BenchModel {
  const facts = frozenFactsNamed('demo-shop-orders.model.json');
  const answer = {
    spanId: 'a', category: 'http.in', name: 'POST', startUnixNano: '0', endUnixNano: '1', status: 'unset', depth: 0,
    attributes: { 'http.request.method': 'POST', 'url.path': '/orders/o-1/cancel', 'http.response.status_code': 409 },
  };
  const changed = runsOf(facts.run!).map((run) =>
    run.scenario === UNEXPECTED_CODE_SCENARIO
      ? ({ ...run, status: 'failed' as const, answeredActs: [{ useCase: 'Cancel an order', status: 409 }], sequence: { traceId: 't', lifelines: [], steps: [answer] } } as unknown as ScenarioRun)
      : run,
  );
  return benchModelOf('orders, a scenario expecting 200 whose act got 409', withRuns(facts, changed));
}

export const NOT_MIGRATED_SCENARIO = 'Hiding the order of another customer changes nothing';

export const NOT_MIGRATED_DELETING = 'orders, a scenario not migrated yet deleting a row';

export function notMigratedScenarioDeletingARow(): BenchModel {
  const facts = frozenFactsNamed('demo-shop-orders.model.json');
  const deletion: SilentEffect = { system: 'db:orders.orders', systemKey: 'db:orders.orders', change: { kind: 'countChange', delta: -1 }, samples: [] };
  const changed = runsOf(facts.run!).map((run) =>
    run.scenario === NOT_MIGRATED_SCENARIO ? { ...run, silentEffects: undefined, movedWhileNotMigrated: true as const, effectsWhileNotMigrated: [deletion] } : run,
  );
  return benchModelOf(NOT_MIGRATED_DELETING, withRuns(facts, changed));
}

export const UNRECOGNIZED_STEP_SCENARIO = "A header of the call reaches the service beside the actor's";

export const UNRECOGNIZED_STEP_ONLY = 'technical bench, a migrated scenario with one step no definition recognizes';

const MISSPELLED_LINE = 19;

export function migratedScenarioWithAnUnrecognizedStep(): BenchModel {
  const facts = frozenFactsNamed('examples-technical-bench.model.json');
  const analysis = facts.analysis;
  const scenario = analysis.models.find((model) => model.scenario === UNRECOGNIZED_STEP_SCENARIO)!;
  const misspelled = scenario.gherkin!.find((step) => step.line === MISSPELLED_LINE)!;
  const text = misspelled.text.replace('received', 'recieved');
  const changed: ScenarioModel = {
    ...scenario,
    semanticSteps: (scenario.semanticSteps ?? 0) - 1,
    gherkin: scenario.gherkin!.map((step) => (step === misspelled ? { ...step, text, semantic: false } : step)),
  };
  const occurrence = { text, role: 'outcome' as const, keyword: 'And', feature: scenario.feature, scenario: scenario.scenario, line: MISSPELLED_LINE, scenarioLine: scenario.line, key: scenario.key };
  return benchModelOf(UNRECOGNIZED_STEP_ONLY, {
    ...facts,
    analysis: { ...analysis, models: analysis.models.map((model) => (model === scenario ? changed : model)), unmatched: [...analysis.unmatched, { occurrence, unknownTypes: [] }] },
  });
}

export const FAILING_BEFORE_ITS_ABSENCE = 'An order awaiting stock is cancelled without asking inventory';

const FIRST_FAILING_THEN = 'Alice receives 200';

/** Orders, one scenario whose first Then fails: Cucumber skips the steps after it, the phrase of absence among them. */
export function oneScenarioFailingBeforeItsAbsence(): BenchModel {
  const facts = frozenFactsNamed('demo-shop-orders.model.json');
  const scenario = facts.analysis.models.find((model) => model.scenario === FAILING_BEFORE_ITS_ABSENCE)!;
  const failing = scenario.gherkin!.findIndex((step) => step.text === FIRST_FAILING_THEN);
  const steps = scenario.gherkin!.map((step, index) => ({ text: step.text, status: index < failing ? 'passed' : index === failing ? 'failed' : 'skipped' }));
  const changed = runsOf(facts.run!).map((run) => (run.scenario === FAILING_BEFORE_ITS_ABSENCE ? ({ ...run, status: 'failed' as const, steps } as ScenarioRun) : run));
  return benchModelOf('orders, a scenario failing before its phrase of absence', withRuns(facts, changed));
}

export function everyBenchModel(): BenchModel[] {
  return [...playedBenchModels(), secondStackFailingOneScenario(), notMigratedScenarioDeletingARow(), migratedScenarioWithAnUnrecognizedStep()];
}
