import { describe, expect, it } from 'vitest';
import { eventsInputOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/events/event-view';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';

describe('what the events screen reads in the model of the page', () => {
  it('reads the events of the model and the use cases they trigger', () => {
    const events = [{ id: 'OrderPlaced', topic: 'orders', domain: 'ordering', scenarios: 2, useCases: ['Ship an order'], covered: true }];
    const actions = [{ name: 'Ship an order' }];

    const input = eventsInputOf({ events, actions } as unknown as ReportModel);

    expect(input).toEqual({ events, useCases: actions });
  });

  it('reads no event from a model that declares none', () => {
    expect(eventsInputOf({ actions: [] } as unknown as ReportModel).events).toEqual([]);
  });
});
