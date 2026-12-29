import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readReportModelFile } from '../../../../../packages/cucumber/src/model/facts/run/frozen-model';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { unprovenCauseOf, unprovenWaysOf } from '../../../../../packages/cucumber/src/model/judgements/project/coverage/way-judgements';
import { upgradedModelOf } from '../../../../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { frontHomePageViewOf, frontSynthesisOf } from '../../../../../packages/cucumber/src/report/pages/run-report/front/home/front-home-input';
import { scriptScreenOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/script/script-view';
import { failuresScreenOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/failures/failures-view';
import { statusSaidOf } from '../../../../../packages/cucumber/src/report/ui/text/case-labels';
import { glanceOf } from '../../../../../packages/cucumber/src/model/judgements/project/project-glance';
import { contextKey } from '../../../../../packages/cucumber/src/model/judgements/project/access-contexts';
import { evidenceByScenario, notPlayedCasesOf } from '../../../../../tools/report-mutations/incomplete-run-readings';
import { reportMutations, type EditedSuite } from '../../../../../tools/report-mutations/report-suite';

// The runs of the storefront that do not play every scenario of the suite, each judged point by point. What is read
// in the sources, for every expectation below:
// - eight When steps declare other ways of doing (`.via`), nine other ways in all: taking a product off sale, opening
//   the cart, the account, the catalog (one each), signing in (one), setting a line aside and putting it back (one
//   each), opening the orders (two);
// - `semantic-cucumber run` plans one variant per other way, in the first scenario of the run that goes through its
//   step, and appends the variants after the paths of the suite (run-configuration.ts, withWayVariants);
// - features/catalog/stock.feature holds 8 scenarios. They write the nominal case and the outage of « Ask to be told
//   when a product is back » and the nominal case of « Cancel a stock alert », and no other scenario writes them.
// The suite as written passes, every scenario of it: `ReportSuite.play()` fails otherwise. A scenario said passed, a call said captured
// and a way said proven rest on that.
const storefront = reportMutations('apps/demo-shop/storefront');
const integration = 'apps/demo-shop/storefront/test/integration';
const OTHER_WAYS = 9;
const STEPS_WITH_WAYS = 8;
const SKIPPING_HOOK = "import { Before } from '@cucumber/cucumber';\nBefore(({ pickle }) => (pickle.uri.endsWith('stock.feature') ? 'skipped' : undefined));\n";
const FAILING_SCENARIO = 'The catalog marks what is out of stock';
const FAILING_HOOK = `import { Before } from '@cucumber/cucumber';\nBefore(({ pickle }) => {\n  if (pickle.name === '${FAILING_SCENARIO}') throw new Error('stopped on purpose');\n});\n`;
const THROUGH_TABS = "import { throughTab } from './through-tabs';\n";

// A Before hook that skips the scenarios of one feature: the project sets them aside, the run stays a run of the whole suite.
const skippingStock: EditedSuite = storefront.edited('steps/catalog.steps.ts', [[THROUGH_TABS, `${THROUGH_TABS}${SKIPPING_HOOK}`]]);
// Cucumber stopped at its first failure: the scenarios after it, and every variant, are skipped.
const stoppedAtTheFirstFailure: EditedSuite = storefront.editedTogether([
  { file: '../../cucumber.mjs', replacements: [["  format: ['summary'],", "  format: ['summary'],\n  failFast: true,"]] },
  { file: 'steps/catalog.steps.ts', replacements: [[THROUGH_TABS, `${THROUGH_TABS}${FAILING_HOOK}`]] },
]);
// Found by its name, not by a line a step added above it would move.
const ALONE_SCENARIO = 'An order without gift wrapping says nothing of it';
let alone: ReportModel;
let aloneReports: string;

beforeAll(async () => {
  await storefront.play();
  aloneReports = storefront.playNarrowedTo(`features/cart/gift.feature:${lineOf('features/cart/gift.feature', ALONE_SCENARIO)}`).reports;
  alone = upgradedModelOf(readReportModelFile(path.join(aloneReports, fs.readdirSync(aloneReports).find((name) => name.endsWith('.model.json'))!)) as ReportModel);
}, 30 * 60_000);
afterAll(() => storefront.cleanUp());

/** The scenarios a feature holds: each Scenario, and each row of the examples of an outline. */
function scenariosOf(feature: string): number {
  let count = 0;
  let examples: 'none' | 'header' | 'rows' = 'none';
  for (const line of fs.readFileSync(path.join(integration, feature), 'utf8').split('\n').map((each) => each.trim())) {
    if (/^Scenario:/.test(line)) count += 1;
    if (/^Examples:/.test(line)) examples = 'header';
    else if (examples !== 'none' && line.startsWith('|')) {
      if (examples === 'rows') count += 1;
      examples = 'rows';
    } else if (examples !== 'none' && line !== '') examples = 'none';
  }
  return count;
}

const lineOf = (feature: string, scenario: string): number => fs.readFileSync(path.join(integration, feature), 'utf8').split('\n').findIndex((line) => line.trim() === `Scenario: ${scenario}`) + 1;
const statusOf = (model: ReportModel, key: string) => model.execution?.byScenario[key]?.status;
const frontScreenOf = (model: ReportModel) => frontHomePageViewOf(upgradedModelOf(model))!.screen;
const wayRowsOf = (model: ReportModel) => (frontScreenOf(model).ways?.cards ?? []).flatMap((card) => card.ways);
const gaugeKindsOf = (model: ReportModel) => (frontScreenOf(model).gauges ?? []).map((gauge) => (gauge as { label?: { key?: string } }).label?.key);

describe('a run of one scenario of the storefront, played alone by its line', () => {
  const played = `cart/gift.feature:${lineOf('features/cart/gift.feature', ALONE_SCENARIO)}|${ALONE_SCENARIO}`;

  it('says it played a part of the suite, the use case of that scenario alone', () => {
    expect(alone.execution?.suitePlayed).toBe('part');
    expect(alone.playedPart?.useCases).toEqual(['Place the order in the cart']);
  });

  it('says above its pages what is left to a complete run on a front', () => {
    expect(fs.readFileSync(path.join(aloneReports, 'semantic-report.html'), 'utf8')).toContain('"key":"report.partialRun.noteOfAPartOfAFront"');
  });

  it('shows on the home of the front the scenarios played and the cases of the use case played, and nothing measured across the suite', () => {
    expect(gaugeKindsOf(alone)).toEqual(['front.health.scenariosGreen', 'front.health.useCaseCases']);
    expect(frontScreenOf(alone).rights).toBeNull();
  });

  it('says of every way of doing that this run did not play it: the scenario goes through no step that has some', () => {
    const rows = wayRowsOf(alone);

    expect(rows).toHaveLength(STEPS_WITH_WAYS + OTHER_WAYS);
    expect(rows.filter((row) => row.count.key !== 'ways.notPlayedByThisRun' || row.countFails)).toEqual([]);
  });

  it('shows the calls the scenario played, and says of every other mock that this run did not play its scenario', () => {
    const said = evidenceByScenario(alone);

    expect([...(said.get(played) ?? [])]).toEqual(['captured']);
    expect([...new Set([...said].filter(([key]) => key !== played).flatMap(([, evidence]) => [...evidence]))]).toEqual(['leftOut']);
  });
});

describe('a run of the whole storefront whose project skips one feature by a hook', () => {
  const skipped = 'catalog/stock.feature';

  it('says it played the whole suite, and shows no banner of a partial run on its page', () => {
    const model = skippingStock.report;

    expect(model.execution?.suitePlayed).toBe('whole');
    expect(model.playedPart).toBeUndefined();
    expect(storefront.pageOf(`edited-${skippingStock.id}`)).not.toContain('"id":"partialRunBanner"');
  });

  it('holds the scenarios of that feature as skipped, and the others as passed', () => {
    const model = skippingStock.report;
    const keys = Object.keys(model.execution?.byScenario ?? {}).filter((key) => !key.includes(' · '));

    expect(keys.filter((key) => key.startsWith(skipped)).map((key) => statusOf(model, key))).toEqual(Array(scenariosOf(`features/${skipped}`)).fill('skipped'));
    expect(new Set(keys.filter((key) => !key.startsWith(skipped)).map((key) => statusOf(model, key)))).toEqual(new Set(['passed']));
  });

  it('says of each mock of a skipped scenario that no call was seen as it was skipped, and of no mock that the run left its scenario out', () => {
    const said = evidenceByScenario(upgradedModelOf(skippingStock.report));
    const ofSkipped = [...said].filter(([key]) => key.startsWith(skipped));

    expect(ofSkipped.length).toBeGreaterThan(0);
    expect([...new Set(ofSkipped.flatMap(([, evidence]) => [...evidence]))]).toEqual(['skipped']);
    expect([...said.values()].some((evidence) => evidence.has('leftOut'))).toBe(false);
  });

  it('says not played, beside what the suite as written leaves, the three cases only the skipped feature writes', () => {
    const asWritten = new Set(notPlayedCasesOf(storefront.report).map((entry) => entry.join(' · ')));

    expect(notPlayedCasesOf(skippingStock.report).filter((entry) => !asWritten.has(entry.join(' · ')))).toEqual([
      ['Ask to be told when a product is back', 'nominal'],
      ['Ask to be told when a product is back', 'outage'],
      ['Cancel a stock alert', 'nominal'],
    ]);
  });

  it('keeps on the home of the front every measure of the whole suite', () => {
    expect(gaugeKindsOf(skippingStock.report)).toEqual(['front.health.scenariosGreen', 'front.health.actionsTouched', 'front.health.useCaseCases', 'front.health.rightsTested']);
  });

  it('says of no way of doing that this run did not play it: the run held every scenario', () => {
    expect(wayRowsOf(skippingStock.report).filter((row) => row.count.key === 'ways.notPlayedByThisRun')).toEqual([]);
  });

  it('says of every step of a skipped scenario that it was not run because the scenario was skipped, never that a step failed', () => {
    const model = upgradedModelOf(skippingStock.report);
    const titles = model.scenarios
      .filter((scenario) => scenario.key.startsWith(skipped))
      .flatMap((scenario) => scriptScreenOf(scenario as never, model.execution?.byScenario[scenario.key] as never, { apis: model.apis ?? [], actorKinds: model.actorKinds ?? {} } as never, false, statusSaidOf).lines)
      .map((line) => line.mark?.title);

    expect(titles.length).toBeGreaterThan(0);
    expect([...new Set(titles.map((title) => JSON.stringify(title)))]).toEqual([JSON.stringify({ key: 'gherkin.notRunScenarioSkipped' })]);
  });

  it('opens in the rights of the front no column the run as written does not open: a skipped scenario asked for no page', () => {
    const asWritten = new Set(frontSynthesisOf(upgradedModelOf(storefront.report)).matrix.contexts.map(contextKey));

    expect(frontSynthesisOf(upgradedModelOf(skippingStock.report)).matrix.contexts.map(contextKey).filter((key) => !asWritten.has(key))).toEqual([]);
  });

  it('says of no right that the outage of its scenario was never met: the skipped ones were never played, the others met theirs', () => {
    const rights = upgradedModelOf(skippingStock.report).actions.flatMap((action) => action.rights.map((right) => [action.name, right.actor, right.unproven]));

    expect(rights.filter(([, , unproven]) => unproven === 'outageNeverMet')).toEqual([]);
  });
});

describe('a run of the whole storefront that Cucumber stopped at its first failure', () => {
  const scriptTitlesOf = (model: ReportModel, keys: readonly string[]) =>
    model.scenarios
      .filter((scenario) => keys.includes(scenario.key))
      .flatMap((scenario) => scriptScreenOf(scenario as never, model.execution?.byScenario[scenario.key] as never, { apis: model.apis ?? [], actorKinds: model.actorKinds ?? {} } as never, false, statusSaidOf).lines)
      .map((line) => JSON.stringify(line.mark?.title));

  // « Called during the event » is a call the run saw: a scenario Cucumber never started saw none.
  it('says of no scenario Cucumber never started that it called a system during its event', () => {
    const model = upgradedModelOf(stoppedAtTheFirstFailure.report);
    const neverStarted = model.scenarios.filter((scenario) => model.execution?.byScenario[scenario.key]?.notStarted === true);

    expect(neverStarted.length).toBeGreaterThan(0);
    expect(neverStarted.flatMap((scenario) => scenario.inputs.filter((input) => input.unverifiedOrigin === true).map((input) => `${scenario.scenario} · ${input.system}`))).toEqual([]);
  });

  // The hook throws before the first step of the failing scenario: none of its steps ran, and none failed.
  it('says of each step of the failing scenario that it stopped before it, and of those of a scenario never started that the run stopped first', () => {
    const model = upgradedModelOf(stoppedAtTheFirstFailure.report);
    const runs = Object.entries(model.execution?.byScenario ?? {}).filter(([key]) => !key.includes(' · '));
    const failing = runs.filter(([key]) => key.endsWith(`|${FAILING_SCENARIO}`)).map(([key]) => key);
    const neverStarted = runs.filter(([, run]) => run.notStarted === true).map(([key]) => key);

    expect([...new Set(scriptTitlesOf(model, failing))]).toEqual([JSON.stringify({ key: 'gherkin.notRunScenarioStopped' })]);
    expect(neverStarted.length).toBeGreaterThan(0);
    expect([...new Set(scriptTitlesOf(model, neverStarted))]).toEqual([JSON.stringify({ key: 'gherkin.notRunScenarioNotStarted' })]);
  });

  it('shows in the Failures view the hook that stopped the failing scenario, and the message it threw', () => {
    const rows = failuresScreenOf(upgradedModelOf(stoppedAtTheFirstFailure.report))?.groups.flatMap((group) => group.rows);

    expect(rows).toMatchObject([{ name: FAILING_SCENARIO, step: { key: 'failures.hook.before' }, message: 'stopped on purpose' }]);
  });

  it('holds the scenario that failed, and skipped the other scenarios of its feature and every variant, which come after the suite', () => {
    const model = stoppedAtTheFirstFailure.report;
    const failing = `catalog/stock.feature:${lineOf('features/catalog/stock.feature', FAILING_SCENARIO)}|${FAILING_SCENARIO}`;
    const variants = Object.values(model.execution?.variants ?? {}).flat();

    expect(Object.entries(model.execution?.byScenario ?? {}).filter(([, run]) => run.status === 'failed').map(([key]) => key)).toEqual([`catalog/stock.feature:${lineOf('features/catalog/stock.feature', FAILING_SCENARIO)}|${FAILING_SCENARIO}`]);
    expect(Object.entries(model.execution?.byScenario ?? {}).filter(([key]) => key.startsWith('catalog/stock.feature') && key !== failing).map(([, run]) => run.status)).toEqual(Array(scenariosOf('features/catalog/stock.feature') - 1).fill('skipped'));
    expect(variants.map((variant) => variant.status)).toEqual(Array(OTHER_WAYS).fill('skipped'));
  });

  it('says of each mock of a skipped scenario that no call was seen as it was skipped, and of no mock that the run left its scenario out', () => {
    const model = stoppedAtTheFirstFailure.report;
    const said = evidenceByScenario(upgradedModelOf(model));
    const ofSkipped = [...said].filter(([key]) => statusOf(model, key) === 'skipped');

    expect(ofSkipped.length).toBeGreaterThan(0);
    expect([...new Set(ofSkipped.flatMap(([, evidence]) => [...evidence]))]).toEqual(['skipped']);
    expect([...said.values()].some((evidence) => evidence.has('leftOut'))).toBe(false);
  });

  it('lists every other way of doing as never played, its variant skipped: the variants come after the scenarios of the suite', () => {
    const unproven = unprovenWaysOf(stoppedAtTheFirstFailure.report.ways, true);

    expect(unproven).toHaveLength(OTHER_WAYS);
    expect([...new Set(unproven.map((way) => unprovenCauseOf(way, false)))]).toEqual(['variantSkipped']);
  });

  // The order Cucumber plays the features in is not read here: the count started is that of the integration test of the
  // library, on a project whose order is known. Read here: the total, every scenario of the suite, and at least the other
  // scenarios of stock.feature not started.
  it('is an interrupted run: its page says it, out of every scenario of the suite, the others of the failing feature not started', () => {
    const page = storefront.pageOf(`edited-${stoppedAtTheFirstFailure.id}`);
    const said = /"key":"report\.interruptedRun\.title","params":\{"count":(\d+),"started":(\d+),"total":(\d+)\}/.exec(page);
    const total = fs.readdirSync(path.join(integration, 'features'), { recursive: true }).filter((name) => String(name).endsWith('.feature')).reduce((count, name) => count + scenariosOf(`features/${String(name)}`), 0);

    expect(said?.[3]).toBe(String(total));
    expect(Number(said?.[2])).toBeLessThanOrEqual(total - (scenariosOf('features/catalog/stock.feature') - 1));
  });

  it('says of no way of doing that this run did not play it: the run held every scenario', () => {
    expect(wayRowsOf(stoppedAtTheFirstFailure.report).filter((row) => row.count.key === 'ways.notPlayedByThisRun')).toEqual([]);
  });

  // The actions touched and the rights are measured across the suite: the scenarios Cucumber never started would tell them wrong.
  it('shows on the home of the front the scenarios played and the cases of its use cases, and nothing measured across the suite', () => {
    expect(gaugeKindsOf(stoppedAtTheFirstFailure.report)).toEqual(['front.health.scenariosGreen', 'front.health.useCaseCases']);
    expect(frontScreenOf(stoppedAtTheFirstFailure.report).rights).toBeNull();
  });

  it('shows on the glance of the project neither the actions touched nor the rights', () => {
    const gauges = glanceOf(stoppedAtTheFirstFailure.report as never, new Date()).gauges.map((gauge) => gauge.key);

    expect(gauges).toContain('cases');
    expect(gauges.filter((gauge) => gauge === 'actions' || gauge === 'rights')).toEqual([]);
  });

  it('says above its pages what is left to a complete run on a front', () => {
    expect(storefront.pageOf(`edited-${stoppedAtTheFirstFailure.id}`)).toContain('"key":"report.interruptedRun.noteOfAFront"');
  });
});
