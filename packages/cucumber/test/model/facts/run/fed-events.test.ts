import { describe, expect, it } from 'vitest';

import { fedEventsOf } from '../../../../src/model/facts/run/fed-events';

describe('the events a service received on the run', () => {
  it('count each scenario run that sent one, a push message always, a bus message only as an event the service declares', () => {
    const runs = [
      { sentMessages: [{ id: 'mute', kind: 'push' as const, step: 'given' as const }, { id: 'OrderShipped', kind: 'bus' as const, step: 'given' as const }] },
      { sentMessages: [{ id: 'mute', kind: 'push' as const, step: 'when' as const }, { id: 'Unheard', kind: 'bus' as const, step: 'given' as const }] },
      { sentMessages: [{ id: 'mute', kind: 'push' as const, step: 'given' as const }, { id: 'mute', kind: 'push' as const, step: 'then' as const }] },
      {},
    ];

    expect(fedEventsOf(runs, new Set(['OrderShipped']))).toEqual([
      { id: 'mute', scenarios: 3 },
      { id: 'OrderShipped', scenarios: 1 },
    ]);
  });
});
