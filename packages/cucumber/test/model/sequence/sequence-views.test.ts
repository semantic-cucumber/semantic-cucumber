import { describe, expect, it } from 'vitest';
import type { Execution } from '../../../src/model/facts/run/execution';
import { withSequenceViews } from '../../../src/model/sequence/sequence-views';
import type { SequenceView } from '../../../src/model/sequence';

const sequence = {
  traceId: 't',
  lifelines: [],
  steps: [
    {
      spanId: 'a',
      category: 'http.in' as const,
      name: 'GET',
      startUnixNano: '0',
      endUnixNano: '1',
      status: 'ok' as const,
      depth: 0,
      attributes: {},
    },
  ],
};

const scenario = { key: 'create.feature:4|Creates an order', feature: 'features/order/create.feature', scenario: 'Creates an order', startedBy: { actors: ['customer'] }, actions: ['Create an order'] };

function execution(runs: Execution['byScenario']): Execution {
  return { summary: { passed: 1, failed: 0, pending: 0, skipped: 0, other: 0, total: 1, variants: 0, durationMs: 1 }, byScenario: runs };
}

describe('sequence views of the report model', () => {
  it('projects the sequence of a known scenario, with its actor and its action', () => {
    const result = withSequenceViews(
      execution({ 'create.feature:4|Creates an order': { status: 'passed', durationMs: 1, sequence } }),
      [scenario],
      [],
      'orders',
    );

    const view = result.byScenario['create.feature:4|Creates an order']?.sequenceView;
    expect(view?.participants.map((participant) => participant.name)).toEqual(['customer', 'orders']);
    expect(view?.messages[0]?.label).toBe('Create an order');
  });

  it('names an incoming call after the use case only when the scenario plays one act: several acts would all take the first', () => {
    const act = (text: string) => ({ text, role: 'action', operation: 'ActorPerforms' });
    const twoActs = { ...scenario, actions: ['Cancel an order', 'Create an order'], gherkin: [act('the customer creates an order'), act('the customer cancels it')] };
    const result = withSequenceViews(execution({ 'create.feature:4|Creates an order': { status: 'passed', durationMs: 1, sequence } }), [twoActs], [], 'orders');

    expect(result.byScenario['create.feature:4|Creates an order']?.sequenceView?.messages[0]?.label).toBe('GET');
  });

  it('keeps as is a view already frozen in the model', () => {
    const frozen: SequenceView = { participants: [], messages: [], rows: [], technical: [] };
    const result = withSequenceViews(
      execution({ 'create.feature:4|Creates an order': { status: 'passed', durationMs: 1, sequence, sequenceView: frozen } }),
      [scenario],
      [],
      'orders',
    );

    expect(result.byScenario['create.feature:4|Creates an order']?.sequenceView).toBe(frozen);
  });

  it('projects nothing for a run the model does not list, nor without a sequence', () => {
    const result = withSequenceViews(
      execution({
        'other.feature:4|Unlisted': { status: 'passed', durationMs: 1, sequence },
        'create.feature:4|Creates an order': { status: 'passed', durationMs: 1 },
      }),
      [scenario],
      [],
      'orders',
    );

    expect(result.byScenario['other.feature:4|Unlisted']?.sequenceView).toBeUndefined();
    expect(result.byScenario['create.feature:4|Creates an order']?.sequenceView).toBeUndefined();
  });
});
