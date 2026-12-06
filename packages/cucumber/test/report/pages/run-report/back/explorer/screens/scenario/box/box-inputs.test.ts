import { describe, expect, it } from 'vitest';

import { boxFailuresOf, boxInputsOf, downTileKey } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-inputs';

describe('the systems a Box draws down', () => {
  const mailbox = { system: 'mail:outbox', family: 'mail' };
  const customers = { system: 'customers:directory', failing: false };

  it('draws a mail box the scenario puts down among the outputs, though nothing is written to it', () => {
    expect(boxFailuresOf({ inputs: [customers], failures: [mailbox] }, [])).toEqual({ inputs: [], outputs: [], added: [mailbox] });
  });

  it('marks the output the scenario expects of a system it puts down, without a second tile', () => {
    expect(boxFailuresOf({ inputs: [customers], failures: [mailbox] }, ['mail:outbox'])).toEqual({ inputs: [], outputs: ['mail:outbox'], added: [] });
  });

  it('adds no tile for a system put down that the outputs already show, its failed write observed or its absence asserted', () => {
    expect(boxFailuresOf({ inputs: [customers], failures: [mailbox] }, [], ['mail:outbox'])).toEqual({ inputs: [], outputs: [], added: [] });
  });

  it('marks the input of a system the scenario reads and puts down by a write', () => {
    const failures = [{ system: 'customers:directory', family: 'partner' }];

    expect(boxFailuresOf({ inputs: [customers], failures }, [])).toEqual({ inputs: ['customers:directory'], outputs: [], added: [] });
  });
});

describe('the inputs of a Box', () => {
  const inputs = [{ system: 'catalog:products' }, { system: 'db:orders' }];
  const readProduct = { system: 'catalog:products:readProduct' };
  const readPrice = { system: 'pricing:prices:readPrice' };
  const releaseStock = { system: 'inventory:reservations:releaseStock', kind: 'command' as const };
  const orderRow = { system: 'db:orders.orders.created' };

  it('hangs what the run read on the dependency that declares it', () => {
    const read = boxInputsOf(inputs, [readProduct], [orderRow]);

    expect(read.dependencies.map((dependency) => dependency.payloads)).toEqual([[readProduct], [orderRow]]);
    expect([read.consumed, read.seeded]).toEqual([[], []]);
  });

  it('keeps a query no dependency declares among the inputs, read', () => {
    expect(boxInputsOf(inputs, [readPrice], []).consumed).toEqual([readPrice]);
  });

  // The release of the stock read as a query, where the APIs tab said a command.
  it('never draws a command the act sent as an input: it is among the outputs', () => {
    expect(boxInputsOf(inputs, [releaseStock], []).consumed).toEqual([]);
  });

  it('hangs a command on a dependency that declares reading it', () => {
    const read = boxInputsOf([{ system: 'inventory:reservations' }], [releaseStock], []);

    expect(read.dependencies[0]?.payloads).toEqual([releaseStock]);
  });

  it('never hangs a command on a dependency that keeps only what it reads of the system', () => {
    const readingTheStock = { system: 'inventory:reservations', ops: ['Read the stock'], kinds: { 'Read the stock': 'query' as const }, keys: { 'Read the stock': 'inventory:reservations:readStock' } };
    const readStock = { system: 'inventory:reservations:readStock', kind: 'query' as const };

    const read = boxInputsOf([readingTheStock], [readStock, releaseStock], []);

    expect(read.dependencies[0]?.payloads).toEqual([readStock]);
    expect(read.consumed).toEqual([]);
  });
});

describe('a tile down in the Box (d27)', () => {
  const scenario = {
    failures: [
      { system: 'inventory:reservations', family: 'partner', outage: 'met' as const },
      { system: 'catalog:products', family: 'partner', outage: 'missed' as const },
      { system: 'payments:refunds', family: 'partner', outage: 'unverified' as const },
      { system: 'mail:outbox', family: 'mail' },
    ],
  };

  it('says down a failure the act met, or one a frozen model does not judge, and says apart one never met or unverified', () => {
    expect(['inventory:reservations', 'catalog:products', 'payments:refunds', 'mail:outbox'].map((system) => downTileKey(scenario, system))).toEqual([
      'box.down',
      'box.downNeverMet',
      'box.downUnverified',
      'box.down',
    ]);
  });
});
