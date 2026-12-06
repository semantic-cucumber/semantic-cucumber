import { describe, expect, it } from 'vitest';
import { isUntriggered, sourceLabelOf, untriggeredDomains } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/pickers/scenario-reach';

const scenario = (domain: string, actions: string[] = [], events?: string[]) => ({ domain, actions, events });

describe('isUntriggered', () => {
  it('recognises a front scenario, with neither action nor event', () => {
    expect(isUntriggered(scenario('tasks'))).toBe(true);
  });

  it('rules out a scenario reached by its action', () => {
    expect(isUntriggered(scenario('tasks', ['createTask']))).toBe(false);
  });

  it('rules out a scenario reached by the event it receives', () => {
    expect(isUntriggered(scenario('notifications', [], ['ProductStockUpdated']))).toBe(false);
  });
});

describe('untriggeredDomains', () => {
  it('lists once, sorted, each domain holding a scenario without a trigger', () => {
    const domains = untriggeredDomains([
      scenario('tasks'),
      scenario('access'),
      scenario('tasks'),
      scenario('billing', ['pay']),
    ]);
    expect(domains).toEqual(['access', 'tasks']);
  });

  it('offers no domain when actions and events reach everything, as in a back corpus', () => {
    expect(untriggeredDomains([scenario('orders', ['placeOrder']), scenario('notifications', [], ['Evt'])])).toEqual([]);
  });
});

describe('the label of a source', () => {
  it('names no source by an empty name', () => {
    expect(sourceLabelOf({ kind: 'none' })).toEqual({ name: '' });
  });
});
