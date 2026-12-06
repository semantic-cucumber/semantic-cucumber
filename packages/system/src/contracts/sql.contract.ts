import type { SqlEngine } from '../drivers/engines';
import { SqlDriver } from '../sql/sql.driver';
import type { Row } from '../sql/clients/sql-client';
import type { SqlCatalog } from '../sql/clients/sql-dialect';
import { expectPlainObjects, expectSame, expectThat, type ContractCase } from './contract';

export interface SqlContractOptions {
  readonly engine: SqlEngine;
  /** A database the contract may write to. */
  readonly url: string;
  /**
   * The table the cases write to, created beforehand by the engine's author (its DDL is the
   * engine's): `id` an integer key, `label` a text, `payload` a JSON column, `moment` a date and time without time
   * zone (`DATETIME`, `TIMESTAMP`, `DATETIME` in SQLite too). Defaults to `contract_rows`.
   */
  readonly table?: string;
}

type ContractRow = Row & { id: number; label: string; payload: unknown; moment: unknown };

/**
 * What a SQL engine must do for a `Systems.SqlDatabase` view to read the same on it as on MySQL
 * and Postgres: read, filter (values as parameters, paths into JSON columns), write to prepare a
 * scenario, observe a table's delta — and, when its dialect declares one, fingerprint a table in a
 * way that moves with the content and not with the order.
 */
export function sqlEngineContract(options: SqlContractOptions): readonly ContractCase[] {
  const table = options.table ?? 'contract_rows';
  let opened: SqlDriver | null = null;
  const driver = (): SqlDriver => (opened ??= new SqlDriver(options.engine.client(options.url), options.engine.dialect));
  const empty = (): Promise<void> => driver().deleteAll(table);
  const labels = async (where = {}): Promise<string[]> =>
    (await driver().rows<ContractRow>(table, where)).map((row) => row.label).sort();

  const cases: ContractCase[] = [
    {
      name: 'inserts a row from its named columns and reads it back',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'first' });
        const rows = await driver().rows<ContractRow>(table);
        expectSame(rows.map((row) => [Number(row.id), row.label]), [[1, 'first']], 'the rows read back');
      },
    },
    {
      name: 'filters rows by equalities, values passed as parameters',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: "O'Brien" });
        await driver().insert(table, { id: 2, label: 'other' });
        expectSame(await labels({ label: "O'Brien" }), ["O'Brien"], 'the rows filtered by a quoted value');
        expectSame(await labels({ id: 2, label: 'other' }), ['other'], 'the rows filtered by two columns');
      },
    },
    {
      name: 'filters by a null as IS NULL, the rows whose column is empty',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'empty' });
        await driver().insert(table, { id: 2, label: 'full', payload: { status: 'sent' } });
        expectSame(await labels({ payload: null }), ['empty'], 'the rows filtered by a null payload');
        await driver().update(table, { payload: null }, { label: 'still empty' });
        expectSame(await labels(), ['full', 'still empty'], 'the rows after an update filtered by a null');
      },
    },
    {
      name: 'stores an object in a JSON column and filters by a path inside it',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'sent', payload: { status: 'sent', to: { order: 'O-1' } } });
        await driver().insert(table, { id: 2, label: 'draft', payload: { status: 'draft', to: { order: 'O-2' } } });
        expectSame(await labels({ 'payload.status': 'sent' }), ['sent'], 'the rows filtered by payload.status');
        expectSame(await labels({ 'payload.to.order': 'O-2' }), ['draft'], 'the rows filtered by payload.to.order');
        const [row] = await driver().rows<ContractRow>(table, { id: 1 });
        expectSame(asObject(row?.payload), { status: 'sent', to: { order: 'O-1' } }, 'the JSON column read back');
      },
    },
    {
      name: 'updates the rows a filter selects, and only them',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'a' });
        await driver().insert(table, { id: 2, label: 'b' });
        await driver().update(table, { id: 1 }, { label: 'changed' });
        expectSame(await labels(), ['b', 'changed'], 'the rows after the update');
      },
    },
    {
      name: 'deletes the rows a filter selects, or the whole table without one',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'a' });
        await driver().insert(table, { id: 2, label: 'b' });
        await driver().deleteAll(table, { label: 'a' });
        expectSame(await labels(), ['b'], 'the rows after a filtered delete');
        await driver().deleteAll(table);
        expectSame(await labels(), [], 'the rows after deleting the table');
      },
    },
    {
      name: 'observes what an act created, updated and removed in a table',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'kept' });
        await driver().insert(table, { id: 2, label: 'removed' });
        const observed = driver().table<ContractRow>(table, {}, 'id');
        const mark = await observed.mark();
        await driver().insert(table, { id: 3, label: 'created' });
        await driver().update(table, { id: 1 }, { label: 'updated' });
        await driver().deleteAll(table, { id: 2 });
        const delta = await observed.since(mark);
        expectSame(delta.created.map((row) => row.label), ['created'], 'the created rows');
        expectSame(delta.updated.map(({ before, after }) => [before.label, after.label]), [['kept', 'updated']], 'the updated rows');
        expectSame(delta.removed.map((row) => row.label), ['removed'], 'the removed rows');
      },
    },
  ];

  cases.push(...catalogCases(options.engine.dialect.catalog, driver, table), instantCase(driver, table, empty), plainRowsCase(driver, table, empty));
  if (options.engine.dialect.fingerprint !== undefined) cases.push(...fingerprintCases(driver, table, empty));

  cases.push({
    name: 'closes its connection',
    async run() {
      await driver().close();
      opened = null;
    },
  });
  return cases;
}

function plainRowsCase(driver: () => SqlDriver, table: string, empty: () => Promise<void>): ContractCase {
  return {
    name: 'reads each row as a plain object',
    async run() {
      await empty();
      await driver().insert(table, { id: 1, label: 'first' });
      expectPlainObjects(await driver().rows<ContractRow>(table), 'row');
    },
  };
}

/** Only for a dialect that declares a fingerprint: without one, the table is read whole, which is always right. */
function fingerprintCases(driver: () => SqlDriver, table: string, empty: () => Promise<void>): ContractCase[] {
  const fingerprint = (): Promise<string> => {
    const read = driver().table(table).fingerprint;
    expectThat(read !== undefined, 'The dialect declares a fingerprint, but the table exposes none: its catalog lists no columns.');
    return (read as () => Promise<string>)();
  };

  return [
    {
      name: 'fingerprints a table: stable at rest, moved by an insert, an update and a delete',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'a' });
        const before = await fingerprint();
        expectSame(await fingerprint(), before, 'the fingerprint of an unchanged table');
        await driver().insert(table, { id: 2, label: 'b' });
        const inserted = await fingerprint();
        expectThat(inserted !== before, 'An insert left the fingerprint unchanged.');
        await driver().update(table, { id: 2 }, { label: 'c' });
        const updated = await fingerprint();
        expectThat(updated !== inserted, 'An update left the fingerprint unchanged: a count alone cannot see it.');
        await driver().deleteAll(table, { id: 2 });
        expectSame(await fingerprint(), before, 'the fingerprint back to the same content');
      },
    },
    {
      name: 'fingerprints where a value lies: moved into a column that was empty, it moves the fingerprint',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: '2', payload: null });
        const before = await fingerprint();
        await driver().update(table, { id: 1 }, { label: null, payload: '2' });
        expectThat((await fingerprint()) !== before, 'An update that moved a value into an empty column left the fingerprint unchanged.');
      },
    },
    {
      name: 'fingerprints the content, whatever the order the rows were written in',
      async run() {
        await empty();
        await driver().insert(table, { id: 1, label: 'a' });
        await driver().insert(table, { id: 2, label: 'b' });
        const ascending = await fingerprint();
        await empty();
        await driver().insert(table, { id: 2, label: 'b' });
        await driver().insert(table, { id: 1, label: 'a' });
        expectSame(await fingerprint(), ascending, 'the fingerprint of the same rows written in another order');
      },
    },
  ];
}

/** Only what the dialect's catalog answers: without it, the table is still read and compared, row by row. */
function catalogCases(catalog: SqlCatalog | undefined, driver: () => SqlDriver, table: string): ContractCase[] {
  return [
    ...(catalog?.columnTypesOf === undefined
      ? []
      : [
          {
            name: 'tells the type of each column, which a seed from a DataTable reads its cells by',
            async run() {
              const types = driver().columnTypes(table);
              expectThat(types !== undefined, 'The catalog declares column types, but the driver reads none.');
              expectSame(Object.fromEntries(await (types as NonNullable<typeof types>)), { id: 'number', label: 'string', payload: 'json', moment: 'date' }, 'the types of the contract table');
            },
          },
        ]),
    ...(catalog?.primaryKeyOf === undefined
      ? []
      : [
          {
            name: 'names the primary key of a table, which tells an updated row from a new one',
            async run() {
              expectSame(await driver().primaryKey(table), ['id'], 'the primary key of the contract table');
            },
          },
        ]),
  ];
}

const INSTANT = '2026-03-01T10:00:00.000Z';

/**
 * A column without time zone holds what the service wrote. Read back through the library, it gives the same instant
 * whatever the zone of the process running the tests. A driver reading it as local time is off by that zone on any
 * machine not in UTC, the developer's own, and a round trip through the library alone hides it.
 */
function instantCase(driver: () => SqlDriver, table: string, empty: () => Promise<void>): ContractCase {
  const momentOf = async (id: number): Promise<number> => instantOf((await driver().rows<ContractRow>(table, { id }))[0]?.moment);
  return {
    name: 'reads and writes a date and time without time zone as the same instant, whatever the zone of the process',
    async run() {
      await empty();
      await driver().sql(`INSERT INTO ${table} (id, label, moment) VALUES (1, 'by the service', '2026-03-01 10:00:00')`);
      await inProcessZone('America/New_York', () => driver().insert(table, { id: 2, label: 'by a Given', moment: new Date(INSTANT) }));
      const inUtc = await inProcessZone('UTC', async () => [await momentOf(1), await momentOf(2)]);
      const inNewYork = await inProcessZone('America/New_York', async () => [await momentOf(1), await momentOf(2)]);
      expectSame([inUtc, inNewYork].map((moments) => moments.map(instantText)), [[INSTANT, INSTANT], [INSTANT, INSTANT]], 'the instants read in UTC, then in New York');
    },
  };
}

async function inProcessZone<T>(zone: string, act: () => Promise<T>): Promise<T> {
  const before = process.env['TZ'];
  process.env['TZ'] = zone;
  try {
    // In a worker thread, Node keeps the zone it started with: the case would pass without testing anything.
    expectThat(new Date(INSTANT).getTimezoneOffset() === offsetIn(zone), `The zone of the process did not change to ${zone}. Play the contract in a process of its own, not in a worker thread (pool: 'forks' in Vitest).`);
    return await act();
  } finally {
    if (before === undefined) delete process.env['TZ'];
    else process.env['TZ'] = before;
  }
}

function offsetIn(zone: string): number {
  const wallClock = new Date(new Date(INSTANT).toLocaleString('en-US', { timeZone: zone }) + ' UTC');
  return (new Date(INSTANT).getTime() - wallClock.getTime()) / 60_000;
}

function instantText(moment: number): string {
  return Number.isNaN(moment) ? 'no instant' : new Date(moment).toISOString();
}

/** A date from most drivers, a text from an engine without a date type: a text without zone names a UTC time. */
function instantOf(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  const text = String(value).replace(' ', 'T');
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`);
}

/** A JSON column comes back parsed from some drivers and as text from others: the content is what counts. */
function asObject(value: unknown): unknown {
  return typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
}
