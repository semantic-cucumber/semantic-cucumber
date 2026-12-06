import { describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { evidenceByScenario, holesOf, notPlayedCasesOf } from './incomplete-run-readings';

const scenario = (key: string, systems: readonly string[]) => ({ key, feature: `features/orders/${key}.feature`, scenario: key, actions: ['Cancel an order'], gherkin: [{ text: `${key} step`, systems: systems.map((system) => ({ key: system })) }] });

describe('what the APIs view says of the mocks of each scenario', () => {
  const model = {
    apis: [{ system: 'inventory', view: 'inventory', family: 'partner', endpoints: [{ key: 'inventory:release', kind: 'command', operation: 'release' }, { key: 'inventory:stock', kind: 'query', operation: 'stock' }] }],
    scenarios: [scenario('cancels', ['inventory:release', 'inventory:stock']), scenario('ships', ['inventory:release'])],
    execution: { byScenario: { cancels: { status: 'passed', observedEffects: [{ system: 'inventory:release', samples: [] }], consumedQueries: [] }, ships: { status: 'skipped' } } },
  } as unknown as ReportModel;

  it('reads each mock as the view reads it: a command by what the run observed, a query by what it consumed', () => {
    expect(evidenceByScenario(model)).toEqual(new Map([['cancels', new Set(['captured', 'unobserved'])], ['ships', new Set(['skipped'])]]));
  });
});

describe('the holes of each use case', () => {
  it('names each by its use case and the key of its effect, sorted, read among the scenarios of one act', () => {
    const effect = (system: string) => ({ system, change: 'created', samples: [] });
    const model = {
      scenariosWithOneAct: [scenario('cancels', []), { ...scenario('ships', []), actions: ['Ship an order'] }],
      execution: {
        byScenario: {
          cancels: { status: 'passed', silentEffects: [effect('db:orders.updated'), effect('db:audit.created')], observedEffects: [] },
          ships: { status: 'passed', silentEffects: [effect('db:shipments.created')], observedEffects: [] },
        },
      },
    } as unknown as ReportModel;

    expect(holesOf(model)).toEqual(['Cancel an order ## db:audit', 'Cancel an order ## db:orders', 'Ship an order ## db:shipments']);
  });
});

describe('the cases written that the run did not play', () => {
  it('lists, by use case and trigger, the written cases the coverage counts whose proof is not played, and no other', () => {
    const model = {
      actions: [
        {
          name: 'Cancel an order',
          cases: [
            { kind: 'nominal', expected: true, applies: true, written: true, proof: 'notPlayed' },
            { kind: 'nominal', trigger: 'legacy', expected: true, applies: true, written: true, proof: 'notPlayed' },
            { kind: 'forbidden', expected: true, applies: true, written: true, proof: 'failed' },
            { kind: 'notFound', expected: true, applies: true, written: false },
            { kind: 'badRequest', expected: false, applies: true, written: true, proof: 'notPlayed' },
            { kind: 'conflict', expected: true, applies: false, written: true, proof: 'notPlayed' },
          ],
          eventCases: [{ kind: 'outage', expected: true, written: true, proof: 'notPlayed' }, { kind: 'nominal', expected: false, written: true, proof: 'notPlayed' }],
        },
        { name: 'Ask to be told when a product is back', cases: [], uiCases: [{ kind: 'outage', expected: true, written: true, proof: 'notPlayed' }, { kind: 'nominal', expected: true, written: true, proof: 'proven' }, { kind: 'forbidden', expected: false, written: true, proof: 'notPlayed' }] },
      ],
    } as unknown as ReportModel;

    expect(notPlayedCasesOf(model)).toEqual([
      ['Ask to be told when a product is back', 'outage'],
      ['Cancel an order', 'nominal'],
      ['Cancel an order', 'nominal', 'legacy'],
      ['Cancel an order', 'outage'],
    ]);
  });
});
