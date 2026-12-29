import { afterEach, describe, expect, it } from 'vitest';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { WatchCost } from '../../../src/runtime/observation/watch-cost';
import { changeOf } from '../../../src/runtime/observation/effect-change';
import { departuresOf } from '../../../src/runtime/fact-checks/screen-occurrences';
import { Operation, Systems, table, together, derived, type ExternalApiDriver, type RecordedRequest, type Observable, type StoredTable } from '@semantic-cucumber/system';
import { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { channelNotObserved, forgetDrivers, nextReadTurn, forgetStubbedQueries, noteStubbedCommand, noteStubbedQuery, noteOutageStub, recordedRequest } from '@semantic-cucumber/system/internal';
import { BUILT, builtByLibrary } from '../../built-by-library';

function journal(name: string) {
  const entries: string[] = [];
  const system: Observable<number, string[]> = builtByLibrary({
    name,
    form: 'journal',
    mark: async () => entries.length,
    since: async (mark: number) => entries.slice(mark),
  });
  return { system, add: (value: string) => entries.push(value) };
}

describe('ScenarioObservation', () => {
  it('stays idle while no Then observes', async () => {
    const observation = new ScenarioObservation();

    expect(observation.idle).toBe(true);
  });

  // A key the browser does not keep yet is marked as such: its mark is undefined, and still a mark.
  it('measures a state whose mark is undefined, as a key the browser did not keep before the act', async () => {
    let kept: string | undefined;
    const key = builtByLibrary({ name: 'storage:shop.cart', form: 'state' as const, mark: async () => kept, since: async () => kept });
    const observation = new ScenarioObservation();
    observation.watch([key]);

    await observation.enterActionGroup();
    kept = 'lamp';

    expect(await observation.delta(key)).toBe('lamp');
  });

  // Non-negotiable: the mark is taken after the Givens.
  it('does not measure what a setup step produced', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    box.add('courriel du Given');
    await observation.enterActionGroup();
    box.add('courriel du When');

    expect(await observation.delta(box.system)).toEqual(['courriel du When']);
  });

  // A When running the same action five times gives one delta: splitting per execution would show only the last.
  it('covers a whole group of Whens, whatever its number of acts', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('un');
    box.add('deux');
    box.add('trois');

    expect(await observation.delta(box.system)).toHaveLength(3);
  });

  // An interleaved scenario is a series of arcs, each measured on its own: the second Then does not see again what
  // the first already asserted.
  it('starts over at each group of Whens', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('du premier arc');
    expect(await observation.delta(box.system)).toEqual(['du premier arc']);

    await observation.enterActionGroup();
    box.add('du second arc');

    expect(await observation.delta(box.system)).toEqual(['du second arc']);
  });

  // The mark does not move, so a Then waiting for asynchronous work can ask again and waiting makes sense.
  it('measures from the same point at every read', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);
    await observation.enterActionGroup();

    expect(await observation.delta(box.system)).toEqual([]);
    box.add('arrivé après coup');

    expect(await observation.delta(box.system)).toEqual(['arrivé après coup']);
  });

  it('says what is missing when no When came before', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await expect(observation.delta(box.system)).rejects.toThrow(/has no mark in this scenario/);
  });

  it('keeps the systems a phrase measured without movement, and only those', async () => {
    const calm = journal('calme');
    const busy = journal('agitée');
    const observation = new ScenarioObservation();
    observation.watch([calm.system, busy.system]);
    await observation.enterActionGroup();
    busy.add('un message');

    await observation.delta(calm.system);
    await observation.delta(busy.system);

    expect(observation.measuredUnchanged()).toEqual(['calme']);
  });

  it('says a phrase was not recognised when its system is not watched', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    await observation.enterActionGroup();

    await expect(observation.delta(box.system)).rejects.toThrow(
      /"boîte" was not watched in this scenario: no phrase of this scenario was recognised/,
    );
  });

  it('names the unknown parameter type that prevented recognising the phrase', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.explainUnwatched((system) => (system === box.system ? ['account', 'account'] : []));
    await observation.enterActionGroup();

    await expect(observation.delta(box.system)).rejects.toThrow(/could not read \({account}\)/);
  });

  it('names the watched systems when another one is asked for', async () => {
    const box = journal('boîte');
    const elsewhere = journal('ailleurs');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);
    await observation.enterActionGroup();

    await expect(observation.delta(elsewhere.system)).rejects.toThrow(/Watched here: boîte/);
  });

  describe('the unasserted effect', () => {
    it('reports what a group produced that no phrase measured', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      await observation.enterActionGroup();
      box.add('jamais asserté');
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([
        { system: box.system, delta: ['jamais asserté'] },
      ]);
    });

    // A channel nobody listened to moved nothing anyone can tell: the run goes on, and only a phrase reading it fails.
    function refusedChannel() {
      const refused = channelNotObserved(new Error('The push channel http://live refused the connection (401 Unauthorized).'));
      return builtByLibrary({ name: 'ws:orderShipped', form: 'journal' as const, mark: async () => ({ at: 0 }), since: async () => { throw refused; } });
    }

    it('leaves out a channel the scenario could not observe', async () => {
      const channel = refusedChannel();
      const observation = new ScenarioObservation();
      observation.watch([channel]);

      await observation.enterActionGroup();
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    it('fails a phrase that reads a channel the scenario could not observe, on the cause', async () => {
      const channel = refusedChannel();
      const observation = new ScenarioObservation();
      observation.watch([channel]);

      await observation.enterActionGroup();

      await expect(observation.delta(channel)).rejects.toThrow('refused the connection (401 Unauthorized)');
    });

    // A phrase that reads a derived slice measured its source, which is not denounced.
    it('does not denounce the source of a derived slice a phrase read', async () => {
      const outbox = journal('mailer:shipmentRequest');
      const mails = derived(outbox.system, 'mails', (entries) => entries.map((entry) => entry.toUpperCase()));
      const observation = new ScenarioObservation();
      observation.watch([outbox.system, mails]);

      await observation.enterActionGroup();
      outbox.add('a request mail');
      expect(await observation.delta(mails)).toEqual(['A REQUEST MAIL']);
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    it('still denounces the source when no phrase read the derived slice', async () => {
      const outbox = journal('mailer:shipmentRequest');
      const mails = derived(outbox.system, 'mails', (entries) => entries);
      const observation = new ScenarioObservation();
      observation.watch([outbox.system, mails]);

      await observation.enterActionGroup();
      outbox.add('a request mail');
      await observation.closeGroup();

      expect(observation.unconsulted().map((movement) => movement.system.name)).toEqual(['mailer:shipmentRequest']);
    });

    it('does not denounce a derived slice when a phrase read its source directly', async () => {
      const outbox = journal('mailer:shipmentRequest');
      const mails = derived(outbox.system, 'mails', (entries) => entries);
      const observation = new ScenarioObservation();
      observation.watch([outbox.system, mails]);

      await observation.enterActionGroup();
      outbox.add('a request mail');
      await observation.delta(outbox.system);
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    // A slice of several journals read together is those journals decoded: each carries its own notice, once.
    describe('a slice derived from journals read together', () => {
      const flattened = (delta: unknown) => Object.values((delta as { byLeaf: Record<string, string[]> }).byLeaf).flat();
      const twoTopics = () => {
        const orders = journal('bus:orders');
        const payments = journal('bus:payments');
        const shipped = derived(together('announced', orders.system, payments.system), 'shipped', flattened);
        return { orders, payments, shipped };
      };

      it('is not denounced beside its journals when all of them are watched', async () => {
        const { orders, payments, shipped } = twoTopics();
        const observation = new ScenarioObservation();
        observation.watch([orders.system, payments.system, shipped]);

        await observation.enterActionGroup();
        orders.add('order shipped');
        await observation.closeGroup();

        expect(observation.unconsulted().map((movement) => movement.system.name)).toEqual(['bus:orders']);
      });

      it('is still denounced when one of its journals is not watched', async () => {
        const { orders, payments, shipped } = twoTopics();
        const observation = new ScenarioObservation();
        observation.watch([orders.system, shipped]);

        await observation.enterActionGroup();
        payments.add('payment captured');
        await observation.closeGroup();

        expect(observation.unconsulted().map((movement) => movement.system.name)).toEqual(['announced.shipped']);
      });

      it('credits each of its journals when a phrase read it', async () => {
        const { orders, payments, shipped } = twoTopics();
        const observation = new ScenarioObservation();
        observation.watch([orders.system, payments.system, shipped]);

        await observation.enterActionGroup();
        orders.add('order shipped');
        payments.add('payment captured');
        await observation.delta(shipped);
        await observation.closeGroup();

        expect(observation.unconsulted()).toEqual([]);
      });

      it('leaves the other journal denounced when a phrase read one of them directly', async () => {
        const { orders, payments, shipped } = twoTopics();
        const observation = new ScenarioObservation();
        observation.watch([orders.system, payments.system, shipped]);

        await observation.enterActionGroup();
        orders.add('order shipped');
        payments.add('payment captured');
        await observation.delta(orders.system);
        await observation.closeGroup();

        expect(observation.unconsulted().map((movement) => movement.system.name)).toEqual(['bus:payments']);
      });
    });

    it('still denounces a derived slice whose source is not watched', async () => {
      const outbox = journal('mailer:shipmentRequest');
      const mails = derived(outbox.system, 'mails', (entries) => entries);
      const observation = new ScenarioObservation();
      observation.watch([mails]);

      await observation.enterActionGroup();
      outbox.add('a request mail');
      await observation.closeGroup();

      expect(observation.unconsulted().map((movement) => movement.system.name)).toEqual(['mailer:shipmentRequest.mails']);
    });

    // A query (`kind: 'ResponseReceived'`) is a dependency, never an effect. Without this filter a GET showed as
    // "observed · unasserted" in the OUTPUT, duplicating its consumed input.
    it('does not denounce a read (query) as a silent effect', async () => {
      const reading = journal('carrier:findParcel');
      const asQuery = { ...reading.system, kind: 'ResponseReceived' } as typeof reading.system;
      const observation = new ScenarioObservation();
      observation.watch([asQuery]);

      await observation.enterActionGroup();
      reading.add('réponse lue, jamais assertée');
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    it('stays silent on what a phrase consulted', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      await observation.enterActionGroup();
      box.add('courriel');
      await observation.delta(box.system);
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    it('stays silent on a system a group did not move', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      await observation.enterActionGroup();
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    // A consulted arc does not clear the next one.
    it('judges each group separately', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      await observation.enterActionGroup();
      box.add('du premier arc');
      await observation.delta(box.system);

      await observation.enterActionGroup();
      box.add('du second arc, jamais regardé');
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([
        { system: box.system, delta: ['du second arc, jamais regardé'] },
      ]);
    });

    it('ignores what happens outside any group', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      box.add('semé par un Given');
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });
  });

  it('forgets everything between two scenarios', async () => {
    const box = journal('boîte');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);
    await observation.enterActionGroup();
    box.add('du scénario précédent');
    await observation.closeGroup();

    observation.reset();

    expect(observation.idle).toBe(true);
    expect(observation.unconsulted()).toEqual([]);
    expect(observation.observed()).toEqual([]);
    await expect(observation.delta(box.system)).rejects.toThrow(/was not watched in this scenario/);
  });

  describe('what a phrase measured', () => {
    it('keeps the actual delta a phrase read', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      await observation.enterActionGroup();
      box.add('courriel');
      await observation.delta(box.system);

      expect(observation.observed()).toEqual([{ system: box.system, delta: ['courriel'] }]);
    });

    it('does not keep an empty measure', async () => {
      const box = journal('boîte');
      const observation = new ScenarioObservation();
      observation.watch([box.system]);

      await observation.enterActionGroup();
      await observation.delta(box.system);

      expect(observation.observed()).toEqual([]);
    });
  });

  describe('the triggering event', () => {
    it('keeps every published event, in order', () => {
      const observation = new ScenarioObservation();

      observation.recordReceivedEvent({ id: 'StockLevelsUpdated', message: { type: 'StockLevelsUpdated' }, payload: {} });
      observation.recordReceivedEvent({ id: 'ProductRemoved', message: { type: 'ProductRemoved' }, payload: {} });

      expect(observation.receivedEvents()).toEqual([
        { id: 'StockLevelsUpdated', message: { type: 'StockLevelsUpdated' }, payload: {} },
        { id: 'ProductRemoved', message: { type: 'ProductRemoved' }, payload: {} },
      ]);
    });

    it('forgets the previous scenario events on reset', () => {
      const observation = new ScenarioObservation();
      observation.recordReceivedEvent({ id: 'X', message: { type: 'X' }, payload: {} });

      observation.reset();

      expect(observation.receivedEvents()).toEqual([]);
    });
  });
});

describe('a composite and its leaves in the same scenario', () => {
  function accounts() {
    const grants = journal('customers:addAddress');
    const reads = journal('customers:readCustomer');
    const composite = together('customers', grants.system, reads.system);

    return { grants, reads, composite };
  }

  it('gives a leaf its share of the composite delta', async () => {
    const { grants, composite } = accounts();
    const observation = new ScenarioObservation();
    observation.watch([composite, grants.system]);

    await observation.enterActionGroup();
    grants.add('POST /roles');

    expect(await observation.delta(grants.system)).toEqual(['POST /roles']);
  });

  // Marking a leaf on its own while a composite covers it would measure it twice: one more query for a state, and
  // two different instants in both cases.
  it('takes one mark per observable, whatever the number of paths', async () => {
    const marks: string[] = [];
    const counted = (name: string) => {
      const base = journal(name);
      return {
        ...base,
        system: { ...base.system, mark: async () => (marks.push(name), base.system.mark()) },
      };
    };
    const leaf = counted('customers:addAddress');
    const composite = together('customers', leaf.system);
    const observation = new ScenarioObservation();
    observation.watch([composite, leaf.system]);

    await observation.enterActionGroup();

    expect(marks).toEqual(['customers:addAddress']);
  });

  // The false accusation the composite made possible: an effect asserted by the neighbouring phrase, denounced as
  // unmeasured.
  it('does not denounce the whole when the leaf that moved was asserted', async () => {
    const { grants, composite } = accounts();
    const observation = new ScenarioObservation();
    observation.watch([composite, grants.system]);

    await observation.enterActionGroup();
    grants.add('POST /roles');
    await observation.delta(grants.system);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  it('denounces the whole, restricted to the leaves nobody read', async () => {
    const { grants, reads, composite } = accounts();
    const observation = new ScenarioObservation();
    observation.watch([composite, grants.system]);

    await observation.enterActionGroup();
    grants.add('POST /roles');
    reads.add('GET /orders/1');
    await observation.delta(grants.system);
    await observation.closeGroup();

    const [movement] = observation.unconsulted();

    expect(movement?.system.name).toBe('customers');
    expect(movement?.delta).toEqual({ byLeaf: { 'customers:readCustomer': ['GET /orders/1'] } });
  });

  // Without the descent, each leaf would be denounced one by one for an effect the phrase had just measured on the
  // whole.
  it('asserting the whole covers its leaves', async () => {
    const { grants, composite } = accounts();
    const observation = new ScenarioObservation();
    observation.watch([composite, grants.system]);

    await observation.enterActionGroup();
    grants.add('POST /roles');
    await observation.delta(composite);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });
});

// A declared state watched cheaply by a fingerprint: an untested write is a hole.
describe('untested state writes', () => {
  /** A table sentinel: a fingerprint we move by hand, and its current rows. */
  function sentinel(name: string, storedTable?: StoredTable) {
    let fp = 'v0';
    const rows = [{ id: 1 }];
    const system: Observable<unknown, unknown> & { fingerprint(): Promise<string> } = builtByLibrary({
      name,
      form: 'state',
      ...(storedTable === undefined ? {} : { storedTable }),
      mark: async () => rows,
      since: async () => ({ created: [], updated: [], removed: [] }),
      fingerprint: async () => fp,
    });
    return { system, rows, wrote: () => (fp = 'v1') };
  }

  // A state read at present gives no rows to diff: taken for a seed, an absent key would pass for an input posed.
  it('watches a state read at present for its writes, without taking what it holds for a seeded input', async () => {
    const key = { ...sentinel('storage:shop.cart').system, readsPresent: true, since: async () => undefined };
    const observation = new ScenarioObservation();
    observation.watchForHoles([], [key]);

    await observation.baselineSeed();
    await observation.captureSeeded();
    await observation.baselineSentinels();
    await observation.snapshotSentinels();

    expect(observation.seededInputs()).toEqual([]);
  });

  it('denounces a changed table no phrase covers', async () => {
    const table = sentinel('db:shipping.shipment');
    const observation = new ScenarioObservation();
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    table.wrote();
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([{ system: table.system, delta: table.rows }]);
  });

  // An asserted write is no hole, but the state still earned its watch: the cost notice must not offer to drop it.
  it('counts a table the act wrote as written, even when a phrase checked it', async () => {
    const table = sentinel('db:shipping.shipment');
    const cost = new WatchCost();
    const observation = new ScenarioObservation();
    observation.meterWatchWith(cost);
    observation.watch([table.system]);
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    await observation.enterActionGroup();
    table.wrote();
    await observation.delta(table.system);
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([]);
    expect(cost.summary()).toEqual([{ name: 'db:shipping.shipment', ms: expect.any(Number), written: true }]);
  });

  it('counts the read of a table the act did not touch, without calling it written', async () => {
    const table = sentinel('db:orders.lines');
    const cost = new WatchCost();
    const observation = new ScenarioObservation();
    observation.meterWatchWith(cost);
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    await observation.snapshotSentinels();
    await observation.holes();

    expect(cost.summary()).toEqual([{ name: 'db:orders.lines', ms: expect.any(Number), written: false }]);
  });

  // A `count:hash` sentinel, the shape the MySQL driver emits: the count is read
  // from the fingerprint, so the net change is known without diffing the rows.
  function countSentinel(name: string) {
    let fp = '3:aaa';
    let read = false;
    const rows = [{ id: 9 }];
    const system: Observable<unknown, unknown> & { fingerprint(): Promise<string> } = builtByLibrary({
      name,
      form: 'state',
      mark: async () => ((read = true), rows),
      since: async () => ({ created: [], updated: [], removed: [] }),
      fingerprint: async () => fp,
    });
    return { system, setFingerprint: (v: string) => (fp = v), wasRead: () => read };
  }

  // On a removal the current rows are the survivors, not what was removed: they are not read.
  it('on a removal, carries the negative count change without reading the rows', async () => {
    const table = countSentinel('db:shipping.shipment');
    const observation = new ScenarioObservation();
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    table.setFingerprint('0:bbb');
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([
      { system: table.system, delta: { countChange: -3, rows: [] } },
    ]);
    expect(table.wasRead()).toBe(false);
  });

  it('on an addition, carries the positive count change and reads the current rows', async () => {
    const table = countSentinel('db:shipping.shipment');
    const observation = new ScenarioObservation();
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    table.setFingerprint('5:bbb');
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([
      { system: table.system, delta: { countChange: 2, rows: [{ id: 9 }] } },
    ]);
    expect(table.wasRead()).toBe(true);
  });

  it('stays silent on a table that did not change', async () => {
    const table = sentinel('db:shipping.shipment');
    const observation = new ScenarioObservation();
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([]);
  });

  it('stays silent when a phrase asserted a facet of the table', async () => {
    const table = sentinel('db:shipping.shipment');
    const facet = journal('db:shipping.shipment.created');
    const observation = new ScenarioObservation();
    observation.watch([facet.system]);
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    await observation.enterActionGroup();
    table.wrote();
    facet.add('POST');
    await observation.delta(facet.system);
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([]);
  });

  // Denounced twice otherwise: once by its unread rows, once by the fingerprint of its table.
  it('leaves the table of a facet read in part covered for its fingerprint', async () => {
    const table = sentinel('db:shipping.shipment');
    const facet = journal('db:shipping.shipment.created');
    const observation = new ScenarioObservation();
    observation.watch([facet.system]);
    observation.watchForHoles([table.system]);

    await observation.baselineSentinels();
    await observation.enterActionGroup();
    table.wrote();
    facet.add('POST');
    observation.noteEntriesRead(facet.system, (await observation.delta(facet.system)) as readonly unknown[], []);
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([]);
  });

  // The docs promise a table without a cheap fingerprint is read in full, slower but right.
  describe('a table whose engine has no fingerprint', () => {
    function unfingerprinted(name: string, storedTable?: StoredTable) {
      const rows: { id: number }[] = [{ id: 1 }];
      const system: Observable<unknown, unknown> = builtByLibrary({
        name,
        form: 'state',
        ...(storedTable === undefined ? {} : { storedTable }),
        mark: async () => rows.map((row) => ({ ...row })),
        since: async () => ({ created: [], updated: [], removed: [] }),
      });
      return { system, insert: (id: number) => rows.push({ id }) };
    }

    it('is watched by its rows, and denounced when an act wrote it unasserted', async () => {
      const table = unfingerprinted('db:orders.orders', { database: 'db:orders', instance: 'default', table: 'orders', sliced: false });
      const observation = new ScenarioObservation();
      observation.watchForHoles([table.system]);

      await observation.baselineSentinels();
      table.insert(2);
      await observation.snapshotSentinels();

      expect(await observation.holes()).toEqual([{ system: table.system, delta: { countChange: 1, rows: [{ id: 1 }, { id: 2 }] } }]);
    });

    it('stays silent when its rows did not change', async () => {
      const table = unfingerprinted('db:orders.orders', { database: 'db:orders', instance: 'default', table: 'orders', sliced: false });
      const observation = new ScenarioObservation();
      observation.watchForHoles([table.system]);

      await observation.baselineSentinels();
      await observation.snapshotSentinels();

      expect(await observation.holes()).toEqual([]);
    });

    it('leaves a state that is no table unwatched, a page read at every step being no cheap watch', async () => {
      const page = unfingerprinted('dom:checkout::summary');
      const observation = new ScenarioObservation();
      observation.watchForHoles([page.system]);

      await observation.baselineSentinels();
      page.insert(2);
      await observation.snapshotSentinels();

      expect(await observation.holes()).toEqual([]);
    });
  });

  // Two views of one table: a write asserted through the whole table is not denounced by a slice of it.
  describe('a table read whole and through a slice', () => {
    const shipments = { database: 'db:shipments', instance: 'default', table: 'shipments' };
    const written = async (asserted: Observable<unknown, unknown>, watched: ReturnType<typeof sentinel>[]): Promise<ScenarioObservation> => {
      const observation = new ScenarioObservation();
      observation.watch([asserted]);
      observation.watchForHoles(watched.map((view) => view.system));
      await observation.baselineSentinels();
      await observation.enterActionGroup();
      for (const view of watched) view.wrote();
      await observation.delta(asserted);
      await observation.snapshotSentinels();
      return observation;
    };

    it('counts the slice covered when a phrase asserted the whole table', async () => {
      const whole = sentinel('db:shipments.shipments', { ...shipments, sliced: false });
      const awaitingLabel = sentinel('db:shipments.awaitingLabel', { ...shipments, sliced: true });

      const observation = await written(whole.system, [whole, awaitingLabel]);

      expect(await observation.holes()).toEqual([]);
    });

    it('still denounces the whole table when a phrase asserted only a slice of it', async () => {
      const whole = sentinel('db:shipments.shipments', { ...shipments, sliced: false });
      const awaitingLabel = sentinel('db:shipments.awaitingLabel', { ...shipments, sliced: true });

      const observation = await written(awaitingLabel.system, [whole, awaitingLabel]);

      expect((await observation.holes()).map((hole) => hole.system.name)).toEqual(['db:shipments.shipments']);
    });

    it('does not count one slice covered by another slice of the same table', async () => {
      const awaitingLabel = sentinel('db:shipments.awaitingLabel', { ...shipments, sliced: true });
      const delivered = sentinel('db:shipments.delivered', { ...shipments, sliced: true });

      const observation = await written(awaitingLabel.system, [awaitingLabel, delivered]);

      expect((await observation.holes()).map((hole) => hole.system.name)).toEqual(['db:shipments.delivered']);
    });

    it('does not count covered a slice of a table of the same name in another database', async () => {
      const whole = sentinel('db:orders.shipments', { database: 'db:orders', instance: 'default', table: 'shipments', sliced: false });
      const awaitingLabel = sentinel('db:shipments.awaitingLabel', { ...shipments, sliced: true });

      const observation = await written(whole.system, [whole, awaitingLabel]);

      expect((await observation.holes()).map((hole) => hole.system.name)).toEqual(['db:shipments.awaitingLabel']);
    });

    it('denounces only the whole table when neither it nor its slice was asserted', async () => {
      const orders = sentinel('db:orders.orders', { database: 'db:orders', instance: 'default', table: 'orders', sliced: false });
      const whole = sentinel('db:shipments.shipments', { ...shipments, sliced: false });
      const awaitingLabel = sentinel('db:shipments.awaitingLabel', { ...shipments, sliced: true });

      const observation = await written(orders.system, [whole, awaitingLabel]);

      expect((await observation.holes()).map((hole) => hole.system.name)).toEqual(['db:shipments.shipments']);
    });

    it('keeps the slice when the table that moved beside it is one of the same name in another database', async () => {
      const orders = sentinel('db:orders.orders', { database: 'db:orders', instance: 'default', table: 'orders', sliced: false });
      const elsewhere = sentinel('db:orders.shipments', { database: 'db:orders', instance: 'default', table: 'shipments', sliced: false });
      const awaitingLabel = sentinel('db:shipments.awaitingLabel', { ...shipments, sliced: true });

      const observation = await written(orders.system, [elsewhere, awaitingLabel]);

      expect((await observation.holes()).map((hole) => hole.system.name)).toEqual(['db:orders.shipments', 'db:shipments.awaitingLabel']);
    });
  });
});

describe('the state seeded by the Givens', () => {
  /** A watched state whose `since` reports a chosen diff from the seed baseline. */
  function seedState(name: string, diff: unknown) {
    const rows = [{ id: 1 }];
    let sinceArg: unknown;
    const system: Observable<unknown, unknown> & { fingerprint(): Promise<string> } = { ...BUILT,
      name,
      form: 'state',
      mark: async () => rows,
      since: async (mark) => ((sinceArg = mark), diff),
      fingerprint: async () => '1:aaa',
    };
    return { system, rows, sinceArgOf: () => sinceArg };
  }

  it('diffs the Given window from the mark taken before the first Given', async () => {
    const state = seedState('db:shipping.shipment', { created: [{ id: 9 }], updated: [], removed: [] });
    const observation = new ScenarioObservation();
    observation.watchForHoles([state.system]);

    await observation.baselineSeed();
    await observation.captureSeeded();

    expect(state.sinceArgOf()).toBe(state.rows);
    expect(observation.seededInputs()).toEqual([
      { system: state.system, delta: { created: [{ id: 9 }], updated: [], removed: [] } },
    ]);
  });

  it('gives no input for a state the Givens did not touch', async () => {
    const state = seedState('db:shipping.shipment', { created: [], updated: [], removed: [] });
    const observation = new ScenarioObservation();
    observation.watchForHoles([state.system]);

    await observation.baselineSeed();
    await observation.captureSeeded();

    expect(observation.seededInputs()).toEqual([]);
  });

  // The seed reads rows (`mark`/`since`) and needs no fingerprint. Tying it to fingerprinted sentinels only was a
  // bug: the Mongo cache of a back service showed no input payload.
  it('seeds a state without fingerprint (a Mongo collection) as an input', async () => {
    const rows = [{ id: 1 }];
    const unfingerprintedState: Observable<unknown, unknown> = builtByLibrary({
      name: 'db:products',
      form: 'state',
      mark: async () => rows,
      since: async () => ({ created: [{ sku: 'sku-1' }], updated: [], removed: [] }),
    });
    const observation = new ScenarioObservation();
    observation.watchForHoles([unfingerprintedState]);

    await observation.baselineSeed();
    await observation.captureSeeded();

    expect(observation.seededInputs()).toEqual([
      { system: unfingerprintedState, delta: { created: [{ sku: 'sku-1' }], updated: [], removed: [] } },
    ]);
  });
});

// Stubbed queries are watched from the global stub registry.
describe('the queries consumed during the When', () => {
  // The stub registry is global: without clearing it a stub would survive into the next test and skew its measure.
  afterEach(() => forgetStubbedQueries());

  it('gives what a stubbed query returned between the mark and the end of the act', async () => {
    const query = journal('query:deliveryAddresses.readOrdersForWarehouses');
    noteStubbedQuery(query.system);
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    query.add('{"orders":["O1"]}');
    await observation.snapshotConsumed();

    expect(observation.consumedInputs()).toEqual([
      { system: query.system, delta: ['{"orders":["O1"]}'], kind: 'query' },
    ]);
  });

  it('names the stubbed queries it marks, so the act can count them as its dependencies', async () => {
    const query = journal('query:sessions.me');
    noteStubbedQuery(query.system);

    expect(await new ScenarioObservation().baselineConsumed()).toEqual([query.system]);
  });

  it('names a stubbed query the act never called', async () => {
    const called = journal('query:sessions.me');
    const uncalled = journal('query:customers.findCustomerByEmail');
    noteStubbedQuery(called.system);
    noteStubbedQuery(uncalled.system);
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    called.add('{"customerId":"c-1"}');
    await observation.snapshotConsumed();

    expect(observation.uncalledStubs()).toEqual(['query:customers.findCustomerByEmail']);
  });

  // A stub called before the `When` step an event arrives in, and not since, belongs to the act before.
  describe('the stubs of the act before an event', () => {
    async function opensThenHears(calledAgainByTheReaction: boolean) {
      const order = journal('orders:orderById');
      noteStubbedQuery(order.system);
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      await observation.markActStep(); // When the customer opens the order
      order.add('{"id":"o-1"}');
      await observation.markActStep(); // When the parcel news arrive
      observation.recordReceivedEvent({ id: 'orderShipped', message: { type: 'orderShipped' }, payload: {} });
      if (calledAgainByTheReaction) order.add('{"id":"o-1"}');
      await observation.snapshotReaction();
      return observation;
    }

    it('name a partner the act before the event called', async () => {
      expect((await opensThenHears(false)).stubsOfTheActBefore()).toEqual(['orders:orderById']);
    });

    it('leave out a partner the reaction called too', async () => {
      expect((await opensThenHears(true)).stubsOfTheActBefore()).toEqual([]);
    });

    it('leave out a partner first called by the reaction', async () => {
      const mail = journal('mail:outbox');
      noteStubbedQuery(mail.system);
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      await observation.markActStep();
      observation.recordReceivedEvent({ id: 'OrderConfirmed', message: { type: 'OrderConfirmed' }, payload: {} });
      mail.add('{"to":"alice"}');
      await observation.snapshotReaction();

      expect(observation.stubsOfTheActBefore()).toEqual([]);
    });

    it('say nothing of a scenario that received no event', async () => {
      const observation = new ScenarioObservation();
      await observation.baselineConsumed();
      await observation.markActStep();

      expect(observation.stubsOfTheActBefore()).toBeUndefined();
    });
  });

  describe('a stubbed command', () => {
    it('names a stubbed command the act never called', async () => {
      const cancelLabel = journal('carrier:labels:cancelLabel');
      noteStubbedCommand(cancelLabel.system);
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      await observation.snapshotConsumed();

      expect(observation.uncalledStubs()).toEqual(['carrier:labels:cancelLabel']);
    });

    it('keeps what a called command answered, as a query: a scenario may read it', async () => {
      const createLabel = journal('carrier:labels:createLabel');
      noteStubbedCommand(createLabel.system);
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      createLabel.add('{"trackingNumber":"TRK-1"}');
      await observation.snapshotConsumed();

      expect(observation.consumedInputs().map((movement) => [movement.system, movement.kind])).toEqual([[createLabel.system, 'command']]);
      expect(observation.uncalledStubs()).toEqual([]);
    });

    it('is not counted among the dependencies the act reads', async () => {
      noteStubbedCommand(journal('carrier:labels:cancelLabel').system);

      expect(await new ScenarioObservation().baselineConsumed()).toEqual([]);
    });

    it('no longer names a command called during the grace delay', async () => {
      const cancelLabel = journal('carrier:labels:cancelLabel');
      noteStubbedCommand(cancelLabel.system);
      const observation = new ScenarioObservation();
      await observation.baselineConsumed();
      await observation.snapshotConsumed();

      await observation.rereadUncalled(500, async () => void cancelLabel.add('a late call'));

      expect(observation.uncalledStubs()).toEqual([]);
    });
  });

  // The service calls from a consumer once the act has answered.
  describe('re-read after a grace delay', () => {
    it('no longer names a stub called during the delay', async () => {
      const late = journal('query:addressBook.readOrder');
      noteStubbedQuery(late.system);
      const observation = new ScenarioObservation();
      await observation.baselineConsumed();
      await observation.snapshotConsumed();

      await observation.rereadUncalled(500, async () => void late.add('a late call'));

      expect(observation.uncalledStubs()).toEqual([]);
    });

    it('waits only when a stub is still at zero calls', async () => {
      const called = journal('query:sessions.me');
      noteStubbedQuery(called.system);
      const observation = new ScenarioObservation();
      await observation.baselineConsumed();
      called.add('{"customerId":"c-1"}');
      await observation.snapshotConsumed();
      const waited: number[] = [];

      await observation.rereadUncalled(500, async (ms) => void waited.push(ms));

      expect(waited).toEqual([]);
    });

    it('waits once, the closing asking again after the last step re-read', async () => {
      const uncalled = journal('query:sessions.me');
      await noteStubbedQuery(uncalled.system);
      const observation = new ScenarioObservation();
      await observation.baselineConsumed();
      await observation.snapshotConsumed();
      const waited: number[] = [];

      await observation.rereadUncalled(500, async (ms) => void waited.push(ms));
      await observation.rereadUncalled(500, async (ms) => void waited.push(ms));

      expect(waited).toEqual([500]);
    });

    // The project's `After` purged the WireMock journal before our re-read.
    it('does not name uncalled a stub it could not read again, its call being unknown', async () => {
      let serverReset = false;
      const stub: Observable<number, string[]> = builtByLibrary({
        name: 'query:addressBook.readOrder',
        form: 'journal',
        mark: async () => 0,
        since: async () => (serverReset ? Promise.reject(new Error('journal reset')) : []),
      });
      noteStubbedQuery(stub);
      const observation = new ScenarioObservation();
      await observation.baselineConsumed();
      await observation.snapshotConsumed();

      await observation.rereadUncalled(500, async () => void (serverReset = true));

      expect(observation.uncalledStubs()).toEqual([]);
    });
  });

  it('does not name a stub the Given that set it up already called, in that same step', async () => {
    const me = journal('query:sessions.me');
    me.add('called by a previous scenario');
    await noteStubbedQuery(me.system);
    const observation = new ScenarioObservation();

    me.add('the socket of the Given authenticates');
    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    expect(observation.uncalledStubs()).toEqual([]);
  });

  it('still names a stub only an earlier scenario called', async () => {
    const me = journal('query:sessions.me');
    me.add('called by a previous scenario');
    await noteStubbedQuery(me.system);
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    expect(observation.uncalledStubs()).toEqual(['query:sessions.me']);
  });

  it('does not name a stub whose journal the Given emptied after setting it up', async () => {
    const entries = ['called by a previous scenario'];
    const me: Observable<number, string[]> = builtByLibrary({
      name: 'query:sessions.me',
      form: 'journal',
      mark: async () => entries.length,
      since: async (mark: number) => {
        if (entries.length < mark) throw new Error('the journal was emptied');
        return entries.slice(mark);
      },
    });
    await noteStubbedQuery(me);
    entries.length = 0;
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    expect(observation.uncalledStubs()).toEqual([]);
  });

  it('does not name a stubbed query whose absence a phrase asserted', async () => {
    const uncalled = journal('query:customers.findCustomerByEmail');
    noteStubbedQuery(uncalled.system);
    const observation = new ScenarioObservation();
    observation.watch([uncalled.system]);

    await observation.baselineConsumed();
    await observation.enterActionGroup();
    await observation.delta(uncalled.system);
    await observation.snapshotConsumed();

    expect(observation.uncalledStubs()).toEqual([]);
  });

  it('gives no input for a stubbed query the application did not read', async () => {
    const query = journal('query:deliveryAddresses.readOrdersForWarehouses');
    noteStubbedQuery(query.system);
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    expect(observation.consumedInputs()).toEqual([]);
  });

  it('measures only what is read after the mark', async () => {
    const query = journal('query:deliveryAddresses.readOrdersForWarehouses');
    noteStubbedQuery(query.system);
    const observation = new ScenarioObservation();

    query.add('lu pendant un Given, hors fenêtre');
    await observation.baselineConsumed();
    query.add('lu pendant le When');
    await observation.snapshotConsumed();

    expect(observation.consumedInputs()).toEqual([
      { system: query.system, delta: ['lu pendant le When'], kind: 'query' },
    ]);
  });
});

// The corpus case: what the developer writes (a mailbox and its types) must be enough, no notion of composite crosses
// the boundary.
describe('a system whose operations are its parts', () => {
  afterEach(() => forgetDrivers());

  /** A two-type outbox, declared and created as the corpus does, over a driver recording sent mails. */
  function outbox() {
    const sent: RecordedRequest[] = [];
    const mail = (template: string) => ({
      add: (subject: string) => sent.push(recordedRequest({ url: '/mail', method: 'POST', bodyText: sentBody(template, subject) })),
    });
    useDrivers({ http: { everything: async () => [...sent] } as unknown as ExternalApiDriver });
    const sending = (template: string) =>
      Operation.command({ description: template, match: { method: 'POST', path: '/mail', body: { matches: [{ template }] } } });

    class Outbox extends Systems.Mailbox.with({
      name: 'mail:outbox',
      operations: {
        report: sending('report'),
        orderShare: sending('orderShare'),
      },
    }) {}

    const box = Outbox.create();
    return { report: mail('report'), orderShare: mail('orderShare'), box };
  }

  const sentBody = (template: string, subject: string) => JSON.stringify({ template, subject });
  const sentMail = (template: string, subject: string) => [expect.objectContaining({ body: { template, subject } })];

  // The composite is made of the instances exposed on the box: reading `box.report` and measuring the whole speak of
  // the same observable.
  it('is the composite of its operations, exposed on the instance', () => {
    const { box } = outbox();

    expect(box.leaves).toContain(box.report);
    // Its commands filter on the body: the calls none of them recognises are a leaf too.
    expect(box.leaves.map((leaf) => leaf.name)).toEqual(['mail:outbox:report', 'mail:outbox:orderShare', 'mail:outbox:undeclared']);
    expect(box.form).toBe('journal');
  });

  it('denounces an unasserted operation but keeps quiet on the consulted ones', async () => {
    const { report, orderShare, box } = outbox();
    const observation = new ScenarioObservation();
    observation.watch([box, box.report]);

    await observation.enterActionGroup();
    report.add('reçu de commande');
    orderShare.add('partage de commande');
    await observation.delta(box.report);
    await observation.closeGroup();

    const [movement] = observation.unconsulted();

    expect(movement?.system.name).toBe('mail:outbox');
    expect(movement?.delta).toEqual({ byLeaf: { 'mail:outbox:orderShare': sentMail('orderShare', 'partage de commande') } });
  });

  // An empty leaf is the effect of nothing: carrying it would drown the real finding under "0 entries".
  it('denounces only the operations that moved, never the empty leaves', async () => {
    const { report, box } = outbox();
    const observation = new ScenarioObservation();
    observation.watch([box]);

    await observation.enterActionGroup();
    report.add('reçu de commande');
    await observation.closeGroup();

    const [movement] = observation.unconsulted();

    expect(movement?.delta).toEqual({ byLeaf: { 'mail:outbox:report': sentMail('report', 'reçu de commande') } });
  });
});

// 054: a failing facet phrase is told what the other facets of its table saw.
describe('the neighbours of a facet', () => {
  it('are the other facets of the watched table that moved, the facet itself left out', async () => {
    const created = journal('db:orders.orderHistory.created');
    const updated = journal('db:orders.orderHistory.updated');
    const removed = journal('db:orders.orderHistory.removed');
    const table = together('db:orders.orderHistory', created.system, updated.system, removed.system);
    const observation = new ScenarioObservation();
    observation.watch([created.system, table]);

    await observation.enterActionGroup();
    updated.add('2000-0000-0014: 002 → 001');

    expect(await observation.movedNeighbours(created.system)).toEqual([
      { name: 'db:orders.orderHistory.updated', delta: ['2000-0000-0014: 002 → 001'] },
    ]);
  });

  it('do not count as consulted: the end-of-scenario notice still names them', async () => {
    const created = journal('db:orders.orderHistory.created');
    const updated = journal('db:orders.orderHistory.updated');
    const table = together('db:orders.orderHistory', created.system, updated.system);
    const observation = new ScenarioObservation();
    observation.watch([created.system, table]);

    await observation.enterActionGroup();
    updated.add('moved');
    await observation.movedNeighbours(created.system);
    await observation.closeGroup();

    expect(observation.unconsulted().map((movement) => movement.system.name)).toContain('db:orders.orderHistory');
  });

  it('are none for a system no watched table holds', async () => {
    const alone = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([alone.system]);
    await observation.enterActionGroup();

    expect(await observation.movedNeighbours(alone.system)).toEqual([]);
  });
});

// d27: a whole system down puts an error on each of its operations; the run tells which of them the act met.
describe('a whole system down', () => {
  afterEach(() => forgetStubbedQueries());

  function systemDown() {
    const reserveStock = journal('inventory:reservations:reserveStock');
    const releaseStock = journal('inventory:reservations:releaseStock');
    noteOutageStub({ operation: reserveStock.system, system: 'inventory:reservations', kind: 'command', whole: true });
    noteOutageStub({ operation: releaseStock.system, system: 'inventory:reservations', kind: 'command', whole: true });
    return { reserveStock, releaseStock };
  }

  it('names the operations the act met, as inputs it read', async () => {
    const { reserveStock } = systemDown();
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    reserveStock.add('503');
    await observation.snapshotConsumed();

    expect(observation.consumedInputs()).toEqual([{ system: reserveStock.system, delta: ['503'], kind: 'command' }]);
    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: ['inventory:reservations:reserveStock'] }]);
  });

  it('never names uncalled an operation of a system down the act did not need', async () => {
    const { reserveStock } = systemDown();
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    reserveStock.add('503');
    await observation.snapshotConsumed();

    expect(observation.uncalledStubs()).toEqual([]);
  });

  it('tells a system down the act never met', async () => {
    systemDown();
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    await observation.snapshotConsumed();
    await observation.rereadUncalled(500, async () => undefined);

    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] }]);
    expect(observation.uncalledStubs()).toEqual([]);
  });

  it('tells an operation put down on its own the act never met, never as an uncalled stub', async () => {
    const reserveStock = journal('inventory:reservations:reserveStock');
    const releaseStock = journal('inventory:reservations:releaseStock');
    noteOutageStub({ operation: reserveStock.system, system: 'inventory:reservations', kind: 'command', whole: false });
    noteOutageStub({ operation: releaseStock.system, system: 'inventory:reservations', kind: 'command', whole: false });
    const observation = new ScenarioObservation();

    await observation.baselineConsumed();
    reserveStock.add('503');
    await observation.snapshotConsumed();
    await observation.rereadUncalled(0, async () => undefined);

    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: ['inventory:reservations:reserveStock'], missed: ['inventory:reservations:releaseStock'] }]);
    expect(observation.uncalledStubs()).toEqual([]);
  });

  // The mock server serves the outage only for its params: a call for others is answered by another stub.
  describe('an operation put down for some params', () => {
    function readStockDownFor(sku: string) {
      const readStock = journal('inventory:stock:readStock');
      noteOutageStub({ operation: readStock.system, system: 'inventory:stock', kind: 'query', whole: false, serves: (request) => request === sku });
      return readStock;
    }

    it('is never met when the act calls the operation only for other params', async () => {
      const readStock = readStockDownFor('mug');
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      readStock.add('lamp');
      await observation.snapshotConsumed();
      await observation.rereadUncalled(0, async () => undefined);

      expect(observation.outagesMet()).toEqual([{ system: 'inventory:stock', met: [], missed: ['inventory:stock:readStock'] }]);
    });

    it('is met when a call of the act carries its params', async () => {
      const readStock = readStockDownFor('mug');
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      readStock.add('lamp');
      readStock.add('mug');
      await observation.snapshotConsumed();

      expect(observation.outagesMet()).toEqual([{ system: 'inventory:stock', met: ['inventory:stock:readStock'] }]);
    });

    it('reads again after the grace delay, a call for its params coming late', async () => {
      const readStock = readStockDownFor('mug');
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      readStock.add('lamp');
      await observation.snapshotConsumed();
      await observation.rereadUncalled(500, async () => void readStock.add('mug'));

      expect(observation.outagesMet()).toEqual([{ system: 'inventory:stock', met: ['inventory:stock:readStock'] }]);
    });

    // A project After may wipe the stub server before the re-read: the first read, which saw the call, still stands.
    it('stays never met when the re-read fails, the first read having seen the call for other params', async () => {
      const readStock = readStockDownFor('mug');
      let wiped = false;
      const since = readStock.system.since;
      readStock.system.since = async (mark: number) => {
        if (wiped) throw new Error('The journal was reset');
        return since(mark);
      };
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      readStock.add('lamp');
      await observation.snapshotConsumed();
      await observation.rereadUncalled(500, async () => void (wiped = true));

      expect(observation.outagesMet()).toEqual([{ system: 'inventory:stock', met: [], missed: ['inventory:stock:readStock'] }]);
    });

    it('waits the grace delay for an outage not met yet, though another of the same operation was', async () => {
      const readStock = journal('inventory:stock:readStock');
      for (const sku of ['mug', 'lamp']) {
        noteOutageStub({ operation: readStock.system, system: 'inventory:stock', kind: 'query', whole: false, serves: (request) => request === sku, selection: sku });
      }
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      readStock.add('mug');
      await observation.snapshotConsumed();
      await observation.rereadUncalled(500, async () => void readStock.add('lamp'));

      expect(observation.outagesMet()).toEqual([{ system: 'inventory:stock', met: ['inventory:stock:readStock'] }]);
    });

    it('is told once for each set of params, the same operation put down twice', async () => {
      const readStock = journal('inventory:stock:readStock');
      for (const sku of ['mug', 'lamp']) {
        noteOutageStub({ operation: readStock.system, system: 'inventory:stock', kind: 'query', whole: false, serves: (request) => request === sku, selection: sku });
      }
      const observation = new ScenarioObservation();

      await observation.baselineConsumed();
      readStock.add('mug');
      await observation.snapshotConsumed();
      await observation.rereadUncalled(0, async () => undefined);

      expect(observation.outagesMet()).toEqual([{ system: 'inventory:stock', met: ['inventory:stock:readStock'], missed: ['inventory:stock:readStock'] }]);
    });
  });

  it('waits the grace delay only when the act met none of its operations', async () => {
    const { reserveStock } = systemDown();
    const observation = new ScenarioObservation();
    await observation.baselineConsumed();
    reserveStock.add('503');
    await observation.snapshotConsumed();
    const waited: number[] = [];

    await observation.rereadUncalled(500, async (ms) => void waited.push(ms));

    expect(waited).toEqual([]);
  });

  it('follows as down an operation mocked before its system was put down, the error having replaced the success', async () => {
    const reserveStock = journal('inventory:reservations:reserveStock');
    noteStubbedCommand(reserveStock.system);
    noteOutageStub({ operation: reserveStock.system, system: 'inventory:reservations', kind: 'command', whole: true });
    const observation = new ScenarioObservation();
    await observation.baselineConsumed();
    reserveStock.add('503');
    await observation.snapshotConsumed();
    const waited: number[] = [];

    await observation.rereadUncalled(500, async (ms) => void waited.push(ms));

    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: ['inventory:reservations:reserveStock'] }]);
    expect(waited).toEqual([]);
  });

  it('never names uncalled an operation mocked before its system was put down', async () => {
    const releaseStock = journal('inventory:reservations:releaseStock');
    noteStubbedCommand(releaseStock.system);
    noteOutageStub({ operation: releaseStock.system, system: 'inventory:reservations', kind: 'command', whole: true });
    const observation = new ScenarioObservation();
    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    await observation.rereadUncalled(500, async () => undefined);

    expect(observation.uncalledStubs()).toEqual([]);
    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] }]);
  });

  // The project's `After` purged the WireMock journal before the re-read.
  it('says unknown whether the act met a system down it could not read again', async () => {
    let journalReset = false;
    const reserveStock: Observable<number, string[]> = builtByLibrary({
      name: 'inventory:reservations:reserveStock',
      form: 'journal',
      mark: async () => 0,
      since: async () => {
        if (journalReset) throw new Error('journal reset');
        return [];
      },
    });
    noteOutageStub({ operation: reserveStock, system: 'inventory:reservations', kind: 'command', whole: true });
    const observation = new ScenarioObservation();
    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    await observation.rereadUncalled(500, async () => void (journalReset = true));

    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: [], unknown: true }]);
  });

  it('counts an operation met during the grace delay', async () => {
    const { releaseStock } = systemDown();
    const observation = new ScenarioObservation();
    await observation.baselineConsumed();
    await observation.snapshotConsumed();

    await observation.rereadUncalled(500, async () => void releaseStock.add('503'));

    expect(observation.outagesMet()).toEqual([{ system: 'inventory:reservations', met: ['inventory:reservations:releaseStock'] }]);
  });
});

describe('the entries a phrase read of what it measured', () => {
  async function measuredBy(observation: ScenarioObservation, system: Observable<unknown, unknown>): Promise<readonly unknown[]> {
    return (await observation.delta(system)) as readonly unknown[];
  }

  it('leaves the entries the phrase did not read denounced, and only those', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    box.add('invoice');
    const measured = await measuredBy(observation, box.system);
    observation.noteEntriesRead(box.system, measured, [measured[0]]);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([{ system: box.system, delta: ['invoice'] }]);
  });

  it('denounces nothing when the phrase read every entry', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    observation.noteEntriesRead(box.system, await measuredBy(observation, box.system), 'all');
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  it('denounces every entry when the phrase read none, as a verb with no callback', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    observation.noteEntriesRead(box.system, await measuredBy(observation, box.system), []);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([{ system: box.system, delta: ['order confirmed'] }]);
  });

  it('counts what each phrase read, two phrases reading one entry each leaving nothing', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    box.add('invoice');
    const first = await measuredBy(observation, box.system);
    observation.noteEntriesRead(box.system, first, [first[0]]);
    const second = await measuredBy(observation, box.system);
    observation.noteEntriesRead(box.system, second, [second[1]]);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  it('denounces nothing once a phrase read every entry, whatever another one read', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    box.add('invoice');
    observation.noteEntriesRead(box.system, await measuredBy(observation, box.system), 'all');
    const later = await measuredBy(observation, box.system);
    observation.noteEntriesRead(box.system, later, [later[0]]);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  it('denounces an entry that came after the phrase read, which no phrase verified', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    observation.noteEntriesRead(box.system, await measuredBy(observation, box.system), 'all');
    box.add('order confirmed again');
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([{ system: box.system, delta: ['order confirmed again'] }]);
  });

  it('denounces the unread entries of a leaf with the leaves nobody read, on the whole', async () => {
    const grants = journal('customers:addAddress');
    const reads = journal('customers:readCustomer');
    const composite = together('customers', grants.system, reads.system);
    const observation = new ScenarioObservation();
    observation.watch([composite, grants.system]);

    await observation.enterActionGroup();
    grants.add('POST /addresses/home');
    grants.add('POST /addresses/work');
    reads.add('GET /customers/1');
    const measured = await measuredBy(observation, grants.system);
    observation.noteEntriesRead(grants.system, measured, [measured[0]]);
    await observation.closeGroup();

    const [movement] = observation.unconsulted();

    expect(movement?.system.name).toBe('customers');
    expect(movement?.delta).toEqual({ byLeaf: { 'customers:addAddress': ['POST /addresses/work'], 'customers:readCustomer': ['GET /customers/1'] } });
  });

  it('denounces every leaf that moved when a phrase read none of a whole, as a verb with no callback', async () => {
    const grants = journal('customers:addAddress');
    const reads = journal('customers:readCustomer');
    const composite = together('customers', grants.system, reads.system);
    const observation = new ScenarioObservation();
    observation.watch([composite]);

    await observation.enterActionGroup();
    grants.add('POST /addresses/home');
    observation.noteEntriesRead(composite, await observation.delta(composite), []);
    await observation.closeGroup();

    const [movement] = observation.unconsulted();

    expect(movement?.delta).toEqual({ byLeaf: { 'customers:addAddress': ['POST /addresses/home'] } });
    expect(observation.observed()).toEqual([]);
  });

  it.each([
    ['before', true],
    ['after', false],
  ])('denounces no entry of a leaf when a phrase read the whole %s another read part of the leaf', async (_order, wholeFirst) => {
    const grants = journal('customers:addAddress');
    const reads = journal('customers:readCustomer');
    const composite = together('customers', grants.system, reads.system);
    const observation = new ScenarioObservation();
    observation.watch([composite]);

    await observation.enterActionGroup();
    grants.add('POST /addresses/home');
    grants.add('POST /addresses/work');
    const readWhole = async () => observation.noteEntriesRead(composite, await observation.delta(composite), 'all');
    const readPart = async () => {
      const measured = await measuredBy(observation, grants.system);
      observation.noteEntriesRead(grants.system, measured, [measured[0]]);
    };
    if (wholeFirst) {
      await readWhole();
      await readPart();
    } else {
      await readPart();
      await readWhole();
    }
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  it('denounces no entry of a source a phrase read in part when another read a slice derived from it', async () => {
    const outbox = journal('mailer:shipmentRequest');
    const mails = derived(outbox.system, 'mails', (entries) => entries);
    const observation = new ScenarioObservation();
    observation.watch([outbox.system, mails]);

    await observation.enterActionGroup();
    outbox.add('a request mail');
    outbox.add('a reminder mail');
    const measured = await measuredBy(observation, outbox.system);
    observation.noteEntriesRead(outbox.system, measured, [measured[0]]);
    observation.noteEntriesRead(mails, await observation.delta(mails), 'all');
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  it('denounces a state whose change is no list when the phrase read nothing of it', async () => {
    let stock = 3;
    const inventory: Observable<number, { readonly from: number; readonly to: number }> = { ...BUILT,
      name: 'cache:stock',
      form: 'state',
      mark: async () => stock,
      since: async (mark) => ({ from: mark, to: stock }),
    };
    const observation = new ScenarioObservation();
    observation.watch([inventory]);

    await observation.enterActionGroup();
    stock = 1;
    observation.noteEntriesRead(inventory, await observation.delta(inventory), []);
    await observation.closeGroup();

    expect(observation.unconsulted().map((movement) => movement.delta)).toEqual([{ from: 3, to: 1 }]);
  });

  // history.feature: hiding an order takes its line off the list, and a phrase that reads that line alone leaves the others.
  it('keeps the occurrences gone from the screen as removals, for the black box and among what stays unread', async () => {
    let shown: readonly unknown[] = [{ id: 'o-1003' }, { id: 'o-1002' }, { id: 'o-1001' }];
    const orders = builtByLibrary({ name: 'OrdersPage.orders', form: 'state', readsPresent: true, mark: async () => shown, since: async () => shown });
    const gone = departuresOf(orders as never) as unknown as Observable<unknown, unknown>;
    const observation = new ScenarioObservation();
    observation.watch([gone]);
    const removedOne = { kind: 'state', created: 0, updated: 0, removed: 1 };

    await observation.enterActionGroup();
    shown = [{ id: 'o-1003' }];
    const measured = await measuredBy(observation, gone);
    observation.noteEntriesRead(gone, measured, [measured[0]]);

    expect(observation.observed().map((movement) => changeOf(movement.delta))).toEqual([removedOne]);
    await observation.closeGroup();
    expect(observation.unconsulted().map((movement) => changeOf(movement.delta))).toEqual([removedOne]);
  });

  it('keeps for the black box only the entries the phrase read', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    box.add('invoice');
    const measured = await measuredBy(observation, box.system);
    observation.noteEntriesRead(box.system, measured, [measured[1]]);

    expect(observation.observed()).toEqual([{ system: box.system, delta: ['invoice'] }]);
  });

  it('keeps nothing for the black box when the phrase read no entry', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    observation.noteEntriesRead(box.system, await measuredBy(observation, box.system), []);

    expect(observation.observed()).toEqual([]);
  });

  it('does not take a system that moved for an absence asserted when the phrase read no entry of it', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    observation.noteEntriesRead(box.system, await measuredBy(observation, box.system), []);

    expect(observation.measuredUnchanged()).toEqual([]);
  });

  it('forgets between two groups what a phrase read', async () => {
    const box = journal('mail:outbox');
    const observation = new ScenarioObservation();
    observation.watch([box.system]);

    await observation.enterActionGroup();
    box.add('order confirmed');
    const first = await measuredBy(observation, box.system);
    observation.noteEntriesRead(box.system, first, []);
    await observation.enterActionGroup();
    box.add('invoice');
    await measuredBy(observation, box.system);
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([{ system: box.system, delta: ['order confirmed'] }]);
  });

  describe('of a declared table', () => {
    type Shipment = { id: number; status: string };

    afterEach(() => forgetDrivers());

    function shipments() {
      const rows: Shipment[] = [];
      const client: Adapters.SqlClient = { query: async () => rows.map((row) => ({ ...row })), close: async () => undefined };
      useDrivers({ sql: { default: Drivers.sqlOver(client, Adapters.dialects.mysql) } });
      const database = Systems.SqlDatabase.create({ name: 'db:shipping', tables: { shipments: table<Shipment>('shipments', { key: 'id' }) } });
      return { rows, state: database.tables.shipments, created: database.tables.shipments.created };
    }

    it('takes a row read then modified before the end of the act for the row that was read', async () => {
      const { rows, state, created } = shipments();
      const observation = new ScenarioObservation();
      observation.watch([state, created]);

      await observation.enterActionGroup();
      rows.push({ id: 1, status: 'AWAITING_LABEL' });
      const measured = await measuredBy(observation, created);
      observation.noteEntriesRead(created, measured, [measured[0]]);
      rows[0]!.status = 'LABELLED';
      nextReadTurn();
      await observation.closeGroup();

      expect(observation.unconsulted()).toEqual([]);
    });

    it('denounces, on the table, the rows of a facet the phrase did not read', async () => {
      const { rows, state, created } = shipments();
      const observation = new ScenarioObservation();
      observation.watch([state, created]);

      await observation.enterActionGroup();
      rows.push({ id: 1, status: 'AWAITING_LABEL' }, { id: 2, status: 'AWAITING_LABEL' });
      const measured = await measuredBy(observation, created);
      observation.noteEntriesRead(created, measured, [measured[0]]);
      nextReadTurn();
      await observation.closeGroup();

      const [movement] = observation.unconsulted();

      expect(movement?.system.name).toBe('db:shipping.shipments');
      expect(movement?.delta).toEqual({ byLeaf: { 'db:shipping.shipments.created': [{ id: 2, status: 'AWAITING_LABEL' }] } });
    });
  });
});
