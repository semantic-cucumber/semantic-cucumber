import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readReportModelFile } from '../../../../../packages/cucumber/src/model/facts/run/frozen-model';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { apisInputOf, operationMocksOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/apis/api-view';
import { homeViewOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../../../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { homeGaugeShown } from '../../../../../tools/report-mutations/home-gauges';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

// Read in the code: place-order.feature plays one use case, « Place an order », which two endpoints serve
// (POST /orders and POST /api/orders), each restricted. A restricted endpoint without a parameter in its path
// expects three cases: the nominal one, the caller not signed in (401) and the caller without the right (403).
// The suite holds four other use cases, which this run does not play.
const suite = reportMutations('apps/demo-shop/orders');
let model: ReportModel;
let reports: string;

beforeAll(() => {
  reports = suite.playNarrowedTo('features/ordering/place-order.feature').reports;
  const modelFile = fs.readdirSync(reports).find((name) => name.endsWith('.model.json'));
  model = readReportModelFile(path.join(reports, modelFile!)) as ReportModel;
}, 20 * 60_000);
afterAll(async () => {
  await suite.cleanUp();
});

const gaugeOf = (kind: 'cases' | 'routes') => homeGaugeShown(model, kind)?.fraction as { params?: { covered: number; total: number } } | undefined;

describe('the report of a run narrowed to one feature', () => {
  it('holds what the run says it played: a part of the suite chosen by hand', () => {
    expect(model.execution?.suitePlayed).toBe('part');
  });

  it('counts its coverage on the use case that feature plays, and on no other', () => {
    expect(model.playedPart?.useCases).toEqual(['Place an order']);
    expect(model.actions.filter((action) => action.constant !== null).map((action) => action.name).sort()).toEqual(['Cancel an order', 'Hide an order from the history', 'List my orders', 'Place an order', 'Refund an order']);
  });

  it('shows on its home the cases of that use case: three for each of its two endpoints', () => {
    expect(gaugeOf('cases')?.params?.total).toBe(6);
  });

  it('shows on its home the routes that use case declares', () => {
    expect(gaugeOf('routes')?.params?.total).toBe(2);
  });

  it('says above its pages what its coverage is computed on', () => {
    const page = fs.readFileSync(path.join(reports, 'semantic-report.html'), 'utf8');

    expect(page).toContain('"key":"report.partialRun.noteOfAPart"');
  });

  it('says of every mock of a scenario outside that feature that this run did not play it, and of none inside', () => {
    const input = apisInputOf(upgradedModelOf(model));
    const said = input.apis
      .flatMap((api) => api.endpoints)
      .flatMap((endpoint) => operationMocksOf(endpoint.key, input.scenarios, () => [], input.standingOf))
      .map((mock) => [mock.scenario.key.startsWith('ordering/place-order.feature'), mock.evidence] as const);

    expect([...new Set(said.filter(([inside]) => !inside).map(([, evidence]) => evidence))]).toEqual(['leftOut']);
    expect(said.filter(([inside, evidence]) => inside && evidence === 'leftOut')).toEqual([]);
  });

  it('proves both ways of placing an order: the only step with ways is written in that feature, which played its variant', () => {
    const rows = (homeViewOf(upgradedModelOf(model)).ways?.cards ?? []).flatMap((card) => card.ways);

    expect(rows.map((row) => [row.name, row.count.key, row.countFails])).toEqual([
      ['the current route', 'ways.scenarios', false],
      ['the legacy route', 'ways.scenarios', false],
    ]);
  });

  it('says the volume of the home is that of the suite, beside a coverage counted on the use case played', () => {
    const { scenarios, useCases, features } = homeViewOf(upgradedModelOf(model)).details;
    const featureFiles = fs.readdirSync('apps/demo-shop/orders/test/integration/features/ordering').map((name) => path.join('apps/demo-shop/orders/test/integration/features/ordering', name));
    const written = featureFiles.reduce((count, file) => count + (fs.readFileSync(file, 'utf8').match(/^\s*Scenario:/gm) ?? []).length, 0);

    expect([scenarios.label, useCases.label, features.label].map((label) => (label as { key: string }).key)).toEqual(['home.more.scenariosInTheSuite', 'home.more.actionsInTheSuite', 'home.more.featuresInTheSuite']);
    expect([scenarios.value, useCases.value, features.value]).toEqual([String(written), '5', String(featureFiles.length)]);
  });

  it('says it at the end of the run too, with the same count of cases', () => {
    const printed = suite.printedBy('narrowed').runConsole;

    expect(printed).toContain('This run played part of the suite. The coverage is computed on the use cases it played.');
    expect(printed).toMatch(/Cases proven: \d+ of 6 expected/);
  });
});
