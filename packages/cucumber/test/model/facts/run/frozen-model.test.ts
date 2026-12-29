import { factsIn, persistedModelOf } from '../../../../src/model/facts/run/persisted-model';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { check, type CheckResult } from '../../../../src/model/check';
import { LIBRARY_VERSION } from '../../../../src/support/library-version';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { frozenFactsOf, readReportModelFile, reportModelOf, shownAs, writeFrozenModel, suiteFolderOf } from '../../../../src/model/facts/run/frozen-model';
import { modelFileName } from '../../../../src/configuration/project/reports-layout';
import type { ReportModel } from '../../../../src/model/judgements/project/model';
import type { HttpRoutesInput } from '../../../../src/model/judgements/project/route-reading';
import { writeRunFile } from '../../../../src/model/facts/run/run-file';

const analysis = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

describe('the frozen model', () => {
  it('reads the step a model wrote under its former operation as a message received', () => {
    const written = {
      format: 3,
      project: 'orders',
      suiteFolder: '',
      analysis: { models: [{ feature: 'orders.feature', scenarioKey: 'orders.feature:3', useCases: [], gherkin: [{ keyword: 'When', operation: 'EventReceived' }] }], useCases: [], unmatched: [] },
    };

    const facts = factsIn(written, 'orders.model.json')!;

    expect(facts.analysis.models[0]!.gherkin?.map((step) => step.operation)).toEqual(['MessageReceived']);
  });

  it('of a later version is refused, both formats named, rather than read as the model an old version froze', () => {
    expect(() => reportModelOf({ format: 4, project: 'orders', scenarios: [] }, '/reports/orders.model.json')).toThrow(expect.objectContaining({ file: '/reports/orders.model.json', format: 4, known: 3 }));
    expect(() => reportModelOf({ format: 3, project: 'orders', analysis: { models: [], useCases: [], unmatched: [] }, run: { format: 4, runs: [] } }, '/reports/orders.model.json')).toThrow(expect.objectContaining({ format: 4, known: 3 }));
  });

  it('keeps the name the project chose to be shown under beside the one of its package', () => {
    const facts = shownAs('Commandes', frozenFactsOf('@acme/orders', analysis));

    const written = JSON.parse(JSON.stringify(persistedModelOf(facts)));

    expect(written).toMatchObject({ project: '@acme/orders', projectName: 'Commandes' });
    expect((reportModelOf(written, 'orders.model.json') as ReportModel).project).toBe('Commandes');
  });

  it('is written beside the run file, under the project name', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));

    const { destination } = writeFrozenModel(directory, '@acme/orders', analysis, []);

    expect(destination).toBe(path.join(directory, 'acme-orders.model.json'));
    expect(JSON.parse(fs.readFileSync(destination, 'utf8'))).toMatchObject({ project: '@acme/orders' });
  });

  it('carries the stylesheet its replay shows, since the store and a static site render from it alone', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const css = '.brand { color: red; }';
    const run = {
      feature: 'shop.feature',
      scenario: 'A visitor opens the shop',
      line: 3,
      status: 'passed',
      replay: [
        {
          moment: 'outcome',
          url: 'http://localhost:4320/',
          viewport: { width: 1280, height: 720 },
          scroll: { x: 0, y: 0 },
          snapshot: { type: 0, id: 1, childNodes: [{ type: 2, id: 2, tagName: 'link', attributes: { rel: 'stylesheet', href: 'styles.css' }, childNodes: [] }] },
        },
      ],
    } as unknown as ScenarioRun;
    const assets = { byUrl: { 'http://localhost:4320/styles.css': 'abc' }, contents: { abc: { contentType: 'text/css', base64: Buffer.from(css).toString('base64') } } } as unknown as Adapters.ReplayAssets;

    const { model } = writeFrozenModel(directory, 'shop', analysis, [run], undefined, assets);

    expect(model.execution?.replayAssets).toEqual({ abc: { contentType: 'text/css', css } });
  });

  it('frames a page element on the node the run file numbers, so the store and the served page frame the same element', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const page = {
      variable: 'AccountPage',
      kind: 'page',
      route: '/account',
      role: 'CONTENT',
      regions: [],
      targets: [{ key: 'close', locator: "UI.by.role('button', { name: 'Close' })", serialized: { kind: 'role', role: 'button', name: 'Close' } }],
    };
    const run = {
      feature: 'account.feature',
      scenario: 'Closing the account asks for confirmation',
      line: 5,
      status: 'passed',
      replay: [
        {
          moment: 'gesture',
          step: 0,
          url: 'http://localhost:4320/account',
          viewport: { width: 1280, height: 720 },
          scroll: { x: 0, y: 0 },
          snapshot: { type: 0, id: 40, childNodes: [{ type: 2, id: 41, tagName: 'button', attributes: {}, childNodes: [] }] },
          gesture: { verb: 'click', target: { box: { x: 1, y: 1, width: 10, height: 10 }, nodeId: 41 }, targetLocator: { kind: 'role', role: 'button', name: 'Close' } },
        },
      ],
    } as unknown as ScenarioRun;

    const { model } = writeFrozenModel(directory, 'shop', { ...analysis, pages: [page] } as unknown as CheckResult, [run]);

    expect(model.pages[0]?.elements?.[0]?.shot?.nodeIds).toEqual([2]);
  });

  it('keeps that no route was looked for, so that a report rebuilt from it asks none, as the console asked none', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));

    const { destination } = writeFrozenModel(directory, 'storefront', analysis, [], { unsought: true });

    expect(readReportModelFile(destination).routesUnsought).toBe(true);
    expect((reportModelOf(JSON.parse(JSON.stringify(persistedModelOf(frozenFactsOf('storefront', analysis, [], { unsought: true })))), 'm.json') as ReportModel).routesUnsought).toBe(true);
  });

  it('flattens a scoped package name into one file name', () => {
    expect(modelFileName('@scope/name')).toBe('scope-name.model.json');
  });
});

const ORDERS = path.resolve(__dirname, '../../../../../..', 'apps/demo-shop/orders');

function ordersRun(): { readonly analysis: CheckResult; readonly runs: ScenarioRun[] } {
  const analysis = check({ root: ORDERS });
  const runs = analysis.models.map(
    (model, index): ScenarioRun => ({
      feature: model.feature,
      scenario: model.scenario,
      line: model.line,
      status: index % 3 === 0 ? 'failed' : 'passed',
      durationMs: 10 + index,
      endedAt: 1_761_900_000_000 + index,
      ...(index % 2 === 0 ? { observedEffects: [{ system: 'orders', change: { kind: 'entries', count: 1 }, samples: ['o-1'] }] } : {}),
      ...(index % 4 === 1 ? { uncalledStubs: ['catalog:getProduct'] } : {}),
      ...(index % 2 === 1 ? { acts: [{ actor: 'customer', authenticated: index % 3 !== 0 }], scopedActs: [{ actor: 'customer', actorScopes: ['shop-1'], targets: [], status: 200 }] } : {}),
    }),
  );
  return { analysis, runs };
}

describe('the frozen model, made of the facts of its run', () => {
  it('keeps the facts only: the project, the library version, the declared routes, the analysis and the run as its file holds it', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const { analysis, runs } = ordersRun();
    const http = { routes: [{ method: 'GET', path: '/orders' }] } as unknown as HttpRoutesInput;

    const { destination } = writeFrozenModel(directory, 'demo-shop-orders', analysis, runs, http);
    writeRunFile(path.join(directory, 'semantic-exec.json'), runs);

    const written = JSON.parse(fs.readFileSync(destination, 'utf8')) as Record<string, unknown>;
    expect(Object.keys(written).sort()).toEqual(['analysis', 'format', 'http', 'libraryVersion', 'project', 'run', 'suiteFolder']);
    expect(written).toMatchObject({ format: 3, libraryVersion: LIBRARY_VERSION, project: 'demo-shop-orders', http });
    // What the report reads, and no diagnostic of check.
    expect(Object.keys(written.analysis as object).sort()).toEqual(['actorKinds', 'apis', 'events', 'families', 'featureFiles', 'models', 'orphanDomains', 'pages', 'unmatched', 'useCases']);
    expect(written.run).toEqual(JSON.parse(fs.readFileSync(path.join(directory, 'semantic-exec.json'), 'utf8')));
  });

  it('writes no path of the machine it ran on', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const { analysis, runs } = ordersRun();

    const { destination } = writeFrozenModel(directory, 'demo-shop-orders', analysis, runs);

    expect(fs.readFileSync(destination, 'utf8')).not.toContain(ORDERS);
  });

  it('gives back, read again, the report the run built at its end', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const { analysis, runs } = ordersRun();
    const http = { routes: [{ method: 'GET', path: '/orders', tags: ['ordering'] }] } as unknown as HttpRoutesInput;

    const { destination, model } = writeFrozenModel(directory, 'demo-shop-orders', analysis, runs, http);

    expect(reportModelOf(JSON.parse(fs.readFileSync(destination, 'utf8')), destination)).toEqual(JSON.parse(JSON.stringify(model)));
  });

  it('gives back the stylesheet its replay shows, read again', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const run = {
      feature: 'shop.feature',
      scenario: 'A visitor opens the shop',
      line: 3,
      status: 'passed',
      durationMs: 5,
      replay: [
        {
          moment: 'outcome',
          url: 'http://localhost:4320/',
          viewport: { width: 1280, height: 720 },
          scroll: { x: 0, y: 0 },
          snapshot: { type: 0, id: 1, childNodes: [{ type: 2, id: 2, tagName: 'link', attributes: { rel: 'stylesheet', href: 'styles.css' }, childNodes: [] }] },
        },
      ],
    } as unknown as ScenarioRun;
    const assets = { byUrl: { 'http://localhost:4320/styles.css': 'abc' }, contents: { abc: { contentType: 'text/css', base64: Buffer.from('.brand { color: red; }').toString('base64') } } } as unknown as Adapters.ReplayAssets;

    const { destination } = writeFrozenModel(directory, 'shop', analysis, [run], undefined, assets);

    expect((reportModelOf(JSON.parse(fs.readFileSync(destination, 'utf8')), destination) as ReportModel).execution?.replayAssets).toEqual({ abc: { contentType: 'text/css', css: '.brand { color: red; }' } });
  });

  it('is read from its file as the report of its facts, as a command given its path reads it', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'frozen-'));
    const { analysis, runs } = ordersRun();

    const { destination, model } = writeFrozenModel(directory, 'demo-shop-orders', analysis, runs);

    expect(readReportModelFile(destination)).toEqual(JSON.parse(JSON.stringify(model)));
  });

  it('keeps a service before any run of it, whose report has no execution', () => {
    const facts = frozenFactsOf('demo-shop-orders', check({ root: ORDERS }));

    expect(facts).not.toHaveProperty('run');
    expect((reportModelOf(JSON.parse(JSON.stringify(persistedModelOf(facts))), 'm.json') as ReportModel).execution).toBeNull();
  });

  // Judged before 2026-11-04, its scenarios are the whole suite and all of one act: none was set apart yet.
  it('reads a model judged by an earlier version as it was written, its scenarios told of one act', () => {
    const judged = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../report', 'screen-guards/models/demo-shop-orders-2026-10-08.model.json'), 'utf8'));

    expect(reportModelOf(judged, 'm.json')).toEqual({ ...judged, scenariosWithOneAct: judged.scenarios });
  });
});

describe('the folder of a suite in its project', () => {
  it.each([
    ['below it', '/shop', '/shop/test/integration', 'test/integration'],
    ['the project itself', '/shop', '/shop', ''],
    ['outside it, which no path from the root names', '/shop', '/suites/shop', ''],
  ])('is told %s', (_where, project, suite, folder) => {
    expect(suiteFolderOf(project, suite)).toBe(folder);
  });
});
