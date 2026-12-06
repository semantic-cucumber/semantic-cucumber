import { describe, expect, it } from 'vitest';
import type { WayCoverage } from '../../../../../../src/model/judgements/project/coverage/way-coverage';
import { waysScreenOf, type WaysInput } from '../../../../../../src/report/pages/run-report/shared/way/way-view';


const ways: WayCoverage[] = [
  {
    step: 'the customer pays (with a) {method}',
    ways: [
      {
        way: 'card',
        isDefault: true,
        runs: [
          { scenario: 'Place an order', scenarioKey: 'orders.feature|Place an order', key: 'orders.feature|Place an order', status: 'passed' },
          { scenario: 'Pay twice', scenarioKey: 'orders.feature|Pay twice', key: 'orders.feature|Pay twice', status: 'failed' },
        ],
      },
      {
        way: 'transfer',
        isDefault: false,
        runs: [
          { scenario: 'Place an order', scenarioKey: 'orders.feature|Place an order', key: 'orders.feature|Place an order#transfer', status: 'passed' },
          { scenario: 'Refund an order', scenarioKey: 'refunds.feature|Refund an order', key: 'refunds.feature|Refund an order#transfer', status: 'skipped' },
        ],
      },
    ],
  },
  {
    step: 'the parcel leaves',
    ways: [
      { way: 'truck', isDefault: true, runs: [{ scenario: 'Ship an order', scenarioKey: 'shipping.feature|Ship an order', key: 'shipping.feature|Ship an order', status: 'passed' }] },
      { way: 'bicycle', isDefault: false, runs: [] },
    ],
  },
];

const scenarios = [
  { key: 'orders.feature|Place an order', feature: 'features/orders.feature', scenario: 'Place an order', label: '[orders]: place an order' },
  { feature: 'features/orders.feature', scenario: 'Pay twice', label: 'pay twice' },
];

const playedScenarios = { passed: 3, failed: 1, other: 0, total: 4 };
const input = (more: Partial<WaysInput> = {}): WaysInput => ({ ways, executed: true, summary: { total: 6, variants: 2, scenarios: playedScenarios }, scenarios, ...more });

describe('the section of the ways', () => {
  it('shows no section without a way', () => {
    expect(waysScreenOf(input({ ways: [] }))).toEqual(null);
  });

  it('introduces the ways, with the scenarios the run played, its runs and their variants when the run has variants', () => {
    expect([waysScreenOf(input())?.intro, waysScreenOf(input({ summary: { total: 6, scenarios: playedScenarios } }))?.intro, waysScreenOf(input({ summary: null }))?.intro]).toEqual([
  [{ key: 'ways.intro' }, { key: 'ways.runsSummary', params: { scenarios: 4, runs: 6, variants: 2 } }],
  [{ key: 'ways.intro' }],
  [{ key: 'ways.intro' }],
]);
  });

  it('writes each step as a sentence and tells each way, its count and its runs after a run', () => {
    expect(waysScreenOf(input())?.cards).toEqual([
  {
    step: 'The customer pays with a ‹method›',
    failing: true,
    ways: [
      {
        name: 'card',
        byDefault: { key: 'ways.byDefault' },
        dot: 'failed',
        count: { key: 'ways.failedOf', params: { failed: 1, total: 2 } },
        countFails: true,
        runs: [{ key: 'orders.feature|Pay twice', way: '', status: 'failed', name: 'Pay twice' }],
      },
      {
        name: 'transfer',
        byDefault: null,
        dot: 'passed',
        count: { key: 'ways.scenarios', params: { count: 2 } },
        countFails: false,
        runs: [
          { key: 'orders.feature|Place an order', way: 'transfer', status: 'passed', name: 'Place an order' },
          { key: 'refunds.feature|Refund an order', way: 'transfer', status: 'skipped', name: 'Refund an order' },
        ],
      },
    ],
  },
  {
    step: 'The parcel leaves',
    failing: false,
    ways: [
      { name: 'truck', byDefault: { key: 'ways.byDefault' }, dot: 'passed', count: { key: 'ways.scenarios', params: { count: 1 } }, countFails: false, runs: [] },
      { name: 'bicycle', byDefault: null, dot: '', count: { key: 'ways.neverPlayed' }, countFails: true, runs: [] },
    ],
  },
]);
  });

  it('tells each way before any run', () => {
    expect(waysScreenOf(input({ executed: false, summary: null }))?.cards.map((card) => card.ways.map(({ name, byDefault, count, countFails }) => ({ name, byDefault, count, countFails })))).toEqual([
  [
    { name: 'card', byDefault: { key: 'ways.byDefault' }, count: { key: 'ways.scenarios', params: { count: 2 } }, countFails: false },
    { name: 'transfer', byDefault: null, count: { key: 'ways.toPlay' }, countFails: false },
  ],
  [
    { name: 'truck', byDefault: { key: 'ways.byDefault' }, count: { key: 'ways.scenarios', params: { count: 1 } }, countFails: false },
    { name: 'bicycle', byDefault: null, count: { key: 'ways.toPlay' }, countFails: false },
  ],
]);
  });
});
