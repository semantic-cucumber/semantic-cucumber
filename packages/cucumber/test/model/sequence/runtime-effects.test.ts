import { describe, expect, it } from 'vitest';
import {
  belongsToSystem,
  declaredSystemEffects,
  findRequestEffect,
  operationLeaf,
  pushedFrameEffects,
  sampleMatchesCall,
  tableWriteEffects,
  type ScenarioEffects,
  publishedEffects,
  readingOf,
  rowsWriteEffects,
} from '../../../src/model/sequence/runtime-effects';

const sample = (method: string, url: string, body?: unknown): string => JSON.stringify({ method, url, body });

function effects(overrides: Partial<ScenarioEffects> = {}): ScenarioEffects {
  return { observed: [], consumed: [], silent: [], ...overrides };
}

describe('effects of the run', () => {
  it('matches a sample by method and exact path, query ignored', () => {
    expect(sampleMatchesCall(sample('POST', '/mail/send?x=1'), 'POST', '/mail/send')).toBe(true);
    expect(sampleMatchesCall(sample('GET', '/mail/send'), 'POST', '/mail/send')).toBe(false);
    expect(sampleMatchesCall('not json', 'POST', '/mail/send')).toBe(false);
  });

  it('finds the effect that recorded a call, with its body', () => {
    const mail = { system: 'mail:outbox → report', samples: [sample('POST', '/send', { to: 'a@x.io' })] };
    const found = findRequestEffect(effects({ silent: [mail] }), 'POST', '/send');
    expect(found?.reference).toEqual({ channel: 'silent', index: 0 });
    expect(found?.request?.body).toEqual({ to: 'a@x.io' });
  });

  it('ties an effect to its system by canonical identity, else by label', () => {
    expect(belongsToSystem({ system: 'x', systemKey: 'customers:directory', samples: [] }, 'customers:directory')).toBe(true);
    expect(belongsToSystem({ system: 'customers:directory:readUser', samples: [] }, 'customers:directory')).toBe(true);
    expect(belongsToSystem({ system: 'customers:directory-v2', samples: [] }, 'customers:directory')).toBe(false);
  });

  it('narrows a system’s payloads to the called operation, never losing anything', () => {
    const read = { system: 'customers:directory:read', systemKey: 'customers:directory', samples: [sample('GET', '/users/1')] };
    const write = { system: 'customers:directory:write', systemKey: 'customers:directory', samples: [sample('PUT', '/users/1')] };
    const all = effects({ observed: [read, write] });
    expect(declaredSystemEffects(all, 'customers:directory', 'PUT', '/users/1')).toEqual([{ channel: 'observed', index: 1 }]);
    expect(declaredSystemEffects(all, 'customers:directory', 'DELETE', '/users/1')).toHaveLength(2);
  });

  it('finds the frame pushed to the client by the event name', () => {
    const pushed = { system: 'ws:stockLevelsUpdated', samples: [] };
    expect(pushedFrameEffects(effects({ observed: [pushed] }), 'stockLevelsUpdated')).toEqual([
      { channel: 'observed', index: 0 },
    ]);
    expect(pushedFrameEffects(effects({ observed: [pushed] }), 'other')).toEqual([]);
  });

  it('ties a database write only to the change-set of its verb', () => {
    const created = { system: 'db:shop.shipment.created', samples: [] };
    const updated = { system: 'shipment / db:shop.shipment.updated', samples: [] };
    const aggregated = { system: 'db:shop.shipment', samples: [] };
    const all = effects({ silent: [created, updated, aggregated] });
    expect(tableWriteEffects(all, 'update', 'shipment')).toEqual([
      { channel: 'silent', index: 1 },
      { channel: 'silent', index: 2 },
    ]);
    expect(tableWriteEffects(all, 'merge', 'shipment')).toHaveLength(3);
    expect(tableWriteEffects(all, 'select', 'shipment')).toEqual([]);
  });

  it('names the operation by the last segment of the effect', () => {
    expect(operationLeaf({ system: 'mail:outbox → checkoutReport', samples: [] })).toBe('checkoutReport');
    expect(operationLeaf({ system: '', samples: [] })).toBe('mail');
  });
});

describe('what a write arrow is tied to', () => {
  const effects = {
    observed: [{ system: 'db:audit.events', samples: ['{"order_id":"o-1","event":"PLACED","at":"…"}'] }, { system: 'bus:orders', samples: ['{}'] }],
    consumed: [],
    silent: [{ system: 'db:audit.events', samples: ['{"order_id":"o-2","event":"CANCELLED"}'] }],
  };

  it('ties an INSERT to the effect that holds its rows, a sample carrying more columns than the statement', () => {
    expect(rowsWriteEffects(effects, [{ order_id: 'o-1', event: 'PLACED' }])).toEqual([{ channel: 'observed', index: 0 }]);
    expect(rowsWriteEffects(effects, [{ order_id: 'o-2', event: 'CANCELLED' }])).toEqual([{ channel: 'silent', index: 0 }]);
    expect(rowsWriteEffects(effects, [{ order_id: 'o-3', event: 'CANCELLED' }])).toEqual([]);
  });

  it('ties a publication to the bus view named after the last word of its topic', () => {
    expect(publishedEffects(effects, 'shop.orders')).toEqual([{ channel: 'observed', index: 1 }]);
    expect(publishedEffects(effects, 'shop.customers')).toEqual([]);
  });

  it('reads an arrow observed as soon as a phrase checked one of its effects, else silent, else consumed', () => {
    expect(readingOf([{ channel: 'silent', index: 0 }, { channel: 'observed', index: 1 }])).toBe('observed');
    expect(readingOf([{ channel: 'consumed', index: 0 }, { channel: 'silent', index: 0 }])).toBe('silent');
    expect(readingOf([{ channel: 'consumed', index: 0 }])).toBe('consumed');
    expect(readingOf([])).toBeUndefined();
  });
});
