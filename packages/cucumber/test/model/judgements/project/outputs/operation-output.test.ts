import { describe, expect, it } from 'vitest';
import { madeByOperation, madeUnderKey, shownOnItsOutput } from '../../../../../src/model/judgements/project/outputs/operation-output';

describe('a change the run measured, made by an operation a scenario expects', () => {
  it('is the call a step checked, named by its operation', () => {
    expect(madeByOperation({ system: 'inventory:reservations:reserveStock' }, 'inventory:reservations', 'reserveStock')).toBe(true);
  });

  it('is the call no step checked, which the run shortens for display', () => {
    const unchecked = { system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock' };

    expect(madeByOperation(unchecked, 'inventory:reservations', 'reserveStock')).toBe(true);
  });

  it('is a row no step checked, read under the table its key names', () => {
    const row = { system: 'db:orders / db:orders.order / db:orders.order.created', systemName: 'db:orders.order.created' };

    expect(madeUnderKey(row, 'db:orders.order')).toBe(true);
    expect(madeUnderKey(row, 'db:orders.order.created')).toBe(true);
    expect(madeUnderKey({ ...row, systemName: 'db:orders.orderLines' }, 'db:orders.order')).toBe(false);
  });

  it('is not the call of another operation of the same system', () => {
    const unchecked = { system: 'inventory:reservations → releaseStock', systemName: 'inventory:reservations:releaseStock' };

    expect(madeByOperation(unchecked, 'inventory:reservations', 'reserveStock')).toBe(false);
  });
});

describe('a change no step checked, drawn on the tile of an expected output rather than on its own', () => {
  it('is the call of its operation, the row of its table, or a part of its system', () => {
    expect(shownOnItsOutput({ system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock' }, { system: 'inventory:reservations', op: 'reserveStock' })).toBe(true);
    expect(shownOnItsOutput({ system: 'db:orders / db:orders.order / db:orders.order.created', systemName: 'db:orders.order.created' }, { system: 'db:orders', key: 'db:orders.order' })).toBe(true);
    expect(shownOnItsOutput({ system: 'mail:outbox → welcome', systemName: 'mail:outbox:welcome' }, { system: 'mail:outbox' })).toBe(true);
    expect(shownOnItsOutput({ system: 'mail:outbox' }, { system: 'mail:outbox' })).toBe(true);
  });

  it('is never another table of the same database, which keeps its own tile', () => {
    const audit = { system: 'db:orders / db:orders.audit', systemName: 'db:orders.audit', systemKey: 'db:orders' };

    expect(shownOnItsOutput(audit, { system: 'db:orders', key: 'db:orders.order' })).toBe(false);
  });

  it('is never another system of the same family, nor a topic only its last name matches', () => {
    expect(shownOnItsOutput({ system: 'push:admin:stockLow' }, { system: 'push:client' })).toBe(false);
    expect(shownOnItsOutput({ system: 'kafka:order' }, { system: 'bus:order' })).toBe(false);
    expect(shownOnItsOutput({ system: 'mail:outboxArchive' }, { system: 'mail:outbox' })).toBe(false);
  });
});
