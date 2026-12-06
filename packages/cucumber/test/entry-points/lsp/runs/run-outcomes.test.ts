import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uriOf } from '../../../../src/entry-points/lsp/workspace/locations';
import type { Requests } from '../../../../src/entry-points/lsp/protocol';
import { fixtureProject } from '../fixture-project';
import { openSession, type LspSession } from '../lsp-session';

const ORDERS = 'features/order/orders.feature';
const OUTLINE = 'features/order/outline.feature';
const scenario = (line: number, key: string, name: string) => ({ feature: ORDERS, line, key, scenario: name });

const MODEL = {
  scenarios: [
    scenario(6, 'lists', 'A customer lists their orders'),
    scenario(10, 'merchandiser', 'A merchandiser lists the orders'),
    scenario(13, 'deletes', 'A customer deletes an order'),
    scenario(17, 'marie', 'Marie lists the orders'),
    scenario(20, 'closes', 'A merchandiser closes the shipments of a customer'),
  ],
  execution: {
    byScenario: {
      lists: { status: 'passed', durationMs: 12 },
      merchandiser: { status: 'failed', durationMs: 3, steps: [{ text: 'a merchandiser lists the orders', status: 'failed', message: 'expected 200' }] },
      deletes: { status: 'skipped' },
      closes: { status: 'undefined' },
    },
  },
};

const { root } = fixtureProject();
const model = path.join(root, 'reports/ide/run.model.json');
let session: LspSession;

beforeAll(async () => {
  fs.mkdirSync(path.dirname(model), { recursive: true });
  fs.writeFileSync(model, JSON.stringify(MODEL));
  fs.writeFileSync(path.join(root, OUTLINE), 'Feature: Outline\n\n  Scenario Outline: Orders <count>\n    When a customer lists the orders\n    Examples:\n      | count |\n      | 1     |\n      | 2     |\n');
  session = await openSession(root);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('how the scenarios of a run went', () => {
  it('is read from the model the run wrote, scenario by scenario', async () => {
    const targets = [6, 10, 13, 17, 20].map((line) => `${ORDERS}:${line}`);
    const outcomes = await session.request<Requests['semanticCucumber/runOutcomes']['result']>('semanticCucumber/runOutcomes', { model: uriOf(model), targets });

    expect(outcomes).toEqual([
      { target: `${ORDERS}:6`, outcome: { kind: 'passed', durationMs: 12 } },
      { target: `${ORDERS}:10`, outcome: { kind: 'failed', durationMs: 3, message: 'a merchandiser lists the orders\nexpected 200' } },
      { target: `${ORDERS}:13`, outcome: { kind: 'skipped' } },
      { target: `${ORDERS}:17`, outcome: { kind: 'errored', message: 'The run did not play this scenario.' } },
      { target: `${ORDERS}:20`, outcome: { kind: 'errored', message: 'A step is undefined.' } },
    ]);
  });

  it('finds an example row of an outline at its own line, the model filing it under its heading', async () => {
    const outline = path.join(root, 'reports/ide/outline.model.json');
    const row = (line: number, name: string) => ({ feature: OUTLINE, line: 3, key: `order/outline.feature:${line}|${name}`, scenario: name });
    fs.writeFileSync(outline, JSON.stringify({
      scenarios: [row(7, 'Orders 1'), row(8, 'Orders 2')],
      execution: { byScenario: { 'order/outline.feature:7|Orders 1': { status: 'passed', durationMs: 5 }, 'order/outline.feature:8|Orders 2': { status: 'skipped' } } },
    }));
    const outcomes = await session.request<Requests['semanticCucumber/runOutcomes']['result']>('semanticCucumber/runOutcomes', { model: uriOf(outline), targets: [`${OUTLINE}:7`, `${OUTLINE}:8`] });

    expect(outcomes).toEqual([
      { target: `${OUTLINE}:7`, outcome: { kind: 'passed', durationMs: 5 } },
      { target: `${OUTLINE}:8`, outcome: { kind: 'skipped' } },
    ]);
  });

  it('says failed a scenario passed by default whose other way failed, with the way and the step that failed', async () => {
    const ways = path.join(root, 'reports/ide/ways.model.json');
    fs.writeFileSync(ways, JSON.stringify({
      scenarios: [scenario(6, 'lists', 'A customer lists their orders')],
      execution: {
        byScenario: {
          lists: { status: 'passed', durationMs: 12 },
          'lists-via': { status: 'failed', durationMs: 4, steps: [{ text: 'a customer lists the orders', status: 'failed', message: 'expected 200' }] },
        },
        variants: { lists: [{ way: 'the cart', key: 'lists-via', status: 'failed' }] },
      },
    }));
    const outcomes = await session.request<Requests['semanticCucumber/runOutcomes']['result']>('semanticCucumber/runOutcomes', { model: uriOf(ways), targets: [`${ORDERS}:6`] });

    expect(outcomes).toEqual([{ target: `${ORDERS}:6`, outcome: { kind: 'failed', durationMs: 12, message: '(via the cart)\na customer lists the orders\nexpected 200' } }]);
  });

  it('names the other way of a scenario passed by default when that way stopped on an undefined step', async () => {
    const ways = path.join(root, 'reports/ide/stopped-way.model.json');
    fs.writeFileSync(ways, JSON.stringify({
      scenarios: [scenario(6, 'lists', 'A customer lists their orders')],
      execution: {
        byScenario: { lists: { status: 'passed', durationMs: 12 }, 'lists-via': { status: 'undefined', steps: [{ text: 'a customer lists the orders by the cart', status: 'undefined' }] } },
        variants: { lists: [{ way: 'the cart', key: 'lists-via', status: 'undefined' }] },
      },
    }));
    const outcomes = await session.request<Requests['semanticCucumber/runOutcomes']['result']>('semanticCucumber/runOutcomes', { model: uriOf(ways), targets: [`${ORDERS}:6`] });

    expect(outcomes).toEqual([{ target: `${ORDERS}:6`, outcome: { kind: 'errored', message: '(via the cart)\na customer lists the orders by the cart (undefined)' } }]);
  });

  it('says not played a scenario whose feature was removed since, the others read', async () => {
    const targets = [`${ORDERS}:6`, 'features/gone/removed.feature:3'];
    const outcomes = await session.request<Requests['semanticCucumber/runOutcomes']['result']>('semanticCucumber/runOutcomes', { model: uriOf(model), targets });

    expect(outcomes).toEqual([
      { target: `${ORDERS}:6`, outcome: { kind: 'passed', durationMs: 12 } },
      { target: 'features/gone/removed.feature:3', outcome: { kind: 'errored', message: 'The run did not play this scenario.' } },
    ]);
  });

  it('says every scenario not played when the model cannot be read', async () => {
    const outcomes = await session.request<Requests['semanticCucumber/runOutcomes']['result']>('semanticCucumber/runOutcomes', { model: uriOf(path.join(root, 'reports/none.model.json')), targets: [`${ORDERS}:6`] });

    expect(outcomes).toEqual([{ target: `${ORDERS}:6`, outcome: { kind: 'errored', message: 'The run did not play this scenario.' } }]);
  });
});
