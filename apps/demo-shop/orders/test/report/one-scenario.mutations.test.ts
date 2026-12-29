import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readReportModelFile } from '../../../../../packages/cucumber/src/model/facts/run/frozen-model';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { homeViewOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../../../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { holeShown } from '../../../../../tools/report-mutations/expectations';
import { homeGaugeShown } from '../../../../../tools/report-mutations/home-gauges';
import { evidenceByScenario, holesOf } from '../../../../../tools/report-mutations/incomplete-run-readings';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

// One scenario of orders played alone by its line, as the IDE plays it, and the history of the runs that do not play
// the whole suite. Read in the sources:
// - « The customer cancels their order, its stock goes back to inventory » plays « Cancel an order » alone; it stubs
//   inventory releasing the stock and checks that inventory is asked to release it, then the audit trail (db:audit);
// - the only step with other ways of doing, « orders N units of », is written in place-order.feature alone;
// - orders declares five use cases: Place an order, Cancel an order, List my orders, Refund an order, Hide an order
//   from the history;
// - a run of part of the suite keeps no point in the history, a run of the whole suite does, whatever it skipped
//   (decisions of 2026-11-28).
// The suite as written passes, every scenario of it: `ReportSuite.play()` fails otherwise.
const orders = reportMutations('apps/demo-shop/orders');
const integration = 'apps/demo-shop/orders/test/integration';
const CANCELLING = 'features/ordering/cancel-order.feature';
const SCENARIO = 'The customer cancels their order, its stock goes back to inventory';
const lineOf = (feature: string, scenario: string): number => fs.readFileSync(path.join(integration, feature), 'utf8').split('\n').findIndex((line) => line.trim() === `Scenario: ${scenario}`) + 1;
const target = `${CANCELLING}:${lineOf(CANCELLING, SCENARIO)}`;
const key = `ordering/cancel-order.feature:${lineOf(CANCELLING, SCENARIO)}|${SCENARIO}`;
const ASSERT_IMPORT = "import assert from 'node:assert/strict';\n";
const SKIPPING_HOOK = "import { Before } from '@cucumber/cucumber';\nBefore(({ pickle }) => (pickle.uri.endsWith('place-order.feature') ? 'skipped' : undefined));\n";
const STACK = 'mysql,kafka';
const FEATURES = path.join(integration, 'features/ordering');
const scenariosIn = (file: string): number => (fs.readFileSync(file, 'utf8').match(/^\s*Scenario:/gm) ?? []).length;
const SUITE = fs.readdirSync(FEATURES).reduce((count, name) => count + scenariosIn(path.join(FEATURES, name)), 0);
const PLACING = scenariosIn(path.join(FEATURES, 'place-order.feature'));

// The audit trail left unchecked, in the scenario played alone.
const auditUnchecked = orders.mutate(SCENARIO).without('And the audit trail records the order as "CANCELLED"').narrowedTo(target);
// The same scenario expecting a status the cancel never answers: it calls its one route, then fails.
const cancelFailing = orders.mutate(SCENARIO).replacing('Alice receives 200', 'Then Alice receives 201').failing().narrowedTo(target);
const history = orders.history([
  { stack: STACK },
  { stack: STACK, edited: { file: 'steps/ordering.steps.ts', replacements: [[ASSERT_IMPORT, `${ASSERT_IMPORT}${SKIPPING_HOOK}`]] } },
  { stack: STACK, feature: target },
]);
// Played alone, it cancels without asking inventory and writes no check of the audit trail: the two scenarios that
// cancel an order once confirmed check it, and this run leaves them out.
const AWAITING_STOCK = 'An order awaiting stock is cancelled without asking inventory';
let alone: ReportModel;
let awaitingStockAlone: ReportModel;

const modelPlayedAlone = (played: string): ReportModel => {
  const reports = orders.playNarrowedTo(played).reports;
  return upgradedModelOf(readReportModelFile(path.join(reports, fs.readdirSync(reports).find((name) => name.endsWith('.model.json'))!)) as ReportModel);
};

beforeAll(async () => {
  await orders.play();
  awaitingStockAlone = modelPlayedAlone(`${CANCELLING}:${lineOf(CANCELLING, AWAITING_STOCK)}`);
  alone = modelPlayedAlone(target);
}, 30 * 60_000);
afterAll(() => orders.cleanUp());

describe('a run of one scenario of orders, played alone by its line', () => {
  it('says it played a part of the suite, the use case of that scenario alone', () => {
    expect(alone.execution?.suitePlayed).toBe('part');
    expect(alone.playedPart?.useCases).toEqual(['Cancel an order']);
  });

  it('shows the calls the scenario played, and says of every other mock that this run did not play its scenario', () => {
    const said = evidenceByScenario(alone);

    expect([...(said.get(key) ?? [])]).toEqual(['captured']);
    expect([...new Set([...said].filter(([other]) => other !== key).flatMap(([, evidence]) => [...evidence]))]).toEqual(['leftOut']);
  });

  it('says of both ways of placing an order that this run did not play them, without a reproach', () => {
    const rows = (homeViewOf(alone).ways?.cards ?? []).flatMap((card) => card.ways);

    expect(rows.map((row) => [row.name, row.count.key, row.countFails])).toEqual([
      ['the current route', 'ways.notPlayedByThisRun', false],
      ['the legacy route', 'ways.notPlayedByThisRun', false],
    ]);
  });

  // Hide an order from the history: a restricted route with a path parameter, whose 403 and 404 no scenario writes.
  it('asks no question of a use case the run did not play, which the run of the whole suite asks', () => {
    const asked = JSON.stringify(homeViewOf(alone).questions);

    expect(JSON.stringify(homeViewOf(upgradedModelOf(orders.report)).questions)).toContain('Hide an order from the history');

    for (const left of ['Place an order', 'List my orders', 'Refund an order', 'Hide an order from the history']) expect(asked).not.toContain(left);
  });

  it('says the volume of the home is that of the suite, and counts the suite', () => {
    const { scenarios } = homeViewOf(alone).details;

    expect([(scenarios.label as { key: string }).key, scenarios.value]).toEqual(['home.more.scenariosInTheSuite', String(SUITE)]);
  });
});

describe('a run of the scenario that cancels an order awaiting stock, played alone', () => {
  it('shows no hole on the audit trail of « Cancel an order », which the scenarios it left out check', () => {
    expect(holesOf(awaitingStockAlone).filter((hole) => hole.startsWith('Cancel an order ## db:audit'))).toEqual([]);
  });

  // It writes to the orders table, the audit trail and the bus: « is now CANCELLED » and « announces » check the
  // first and the last, the scenarios left out the audit trail.
  it('shows no hole at all: every effect it leaves is checked by a scenario of its use case', () => {
    expect(holesOf(awaitingStockAlone)).toEqual([]);
  });
});

describe('the same scenario played alone, its audit trail left unchecked', () => {
  it('shows the write on the audit trail no phrase checks any more, which the same scenario played alone as written does not', () => {
    expect(auditUnchecked).toShowHole('db:audit');
    expect(holeShown({ model: alone, scenario: SCENARIO }, 'db:audit')).toBeDefined();
  });

  it('is still a run of part of the suite', () => {
    expect(auditUnchecked.inRuns().map(({ mutant }) => mutant.model.execution?.suitePlayed)).toEqual(['part']);
  });
});

// « Cancel an order » declares one route, POST /orders/:id/cancel (semantics/domains/ordering/use-cases.ts), and is the
// only use case this run plays: the scenario that calls it failing, the route is attached and left uncovered by a failure.
describe('the same scenario played alone, failing after it called its route', () => {
  it('writes under the gauge of the routes the route it attached, uncovered by the scenario that failed', () => {
    const routes = homeGaugeShown(cancelFailing.inRuns()[0]!.mutant.model, 'routes');

    expect(routes?.fraction).toEqual({ key: 'home.stat.routesFraction', params: { covered: 0, total: 1 } });
    expect(routes?.gap).toEqual([
      { key: 'home.stat.routesAttached', params: { count: 1 } },
      { key: 'home.stat.routesUncoveredFailed', params: { count: 1, failed: 1 } },
    ]);
  });

  it('writes no gap under it when the same scenario passes', () => {
    expect(homeGaugeShown(alone, 'routes')?.gap).toEqual([]);
  });
});

describe('the history of the runs that do not play the whole suite', () => {
  // Told apart by what each measured: the suite all green, then the suite with place-order.feature skipped.
  it('keeps the point of the whole suite, then of the whole suite whose project skips a feature, and none of a run of one scenario', () => {
    const measured = (snapshots: readonly { readonly at: string; readonly run?: { readonly total: number; readonly passed: number } }[]) =>
      [...snapshots].sort((one, other) => one.at.localeCompare(other.at)).map((snapshot) => [snapshot.run?.total, snapshot.run?.passed]);

    expect(measured(history.kept.snapshots)).toEqual([[SUITE, SUITE], [SUITE, SUITE - PLACING]]);
    expect(measured(history.kept.homeLine)).toEqual([[SUITE, SUITE], [SUITE, SUITE - PLACING]]);
  });
});
