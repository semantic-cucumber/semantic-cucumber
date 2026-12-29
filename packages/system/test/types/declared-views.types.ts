import { cacheKeys, table, type CacheDeclaration, type CellTable, type Columns, type ColumnType, type ColumnTypes, type DeclaredView, type DocumentDatabaseDeclaration, type Facets, type KeyEntry, type KeysDeclaration, type KeysDeclarations, type KeysGroup, type KeysObservable, type CacheValue, type RowKey, type RowValues, type SeedOptions, type SetOptions, type SqlDatabaseDeclaration, type TableDeclaration, type TableDeclarations, type TableGroup, type ViewSettings, type Where } from '../../src/index';
import { CacheSystem } from '../../src/cache/cache';
import { SqlDatabaseSystem } from '../../src/core/tables';

/** Compiled, never run: a `@ts-expect-error` that stops being true, on a type that lets anything through, becomes an error itself. */
type OrderRow = { orderId: string; status: string; total: number };
type CartValue = { items: string };

const ordersTables = { orders: table<OrderRow>('orders', { key: 'orderId' }) };

export const keptBetweenScenarios: ViewSettings = { resetEachScenario: false, watchUnassertedWrites: false };
// @ts-expect-error — a view is reset at each scenario or it is not.
export const resetSometimes: ViewSettings = { resetEachScenario: 'sometimes' };

export const OrdersDb: DeclaredView<SqlDatabaseSystem, { readonly tables: TableGroup<typeof ordersTables> }> = SqlDatabaseSystem.with({ name: 'db:orders', tables: ordersTables });
// @ts-expect-error — a view carries what it declared, and nothing else.
void OrdersDb.create().collections;

export const keyedOrders: TableDeclaration<OrderRow> = { table: 'orders', key: 'orderId', where: { status: 'PLACED' } };
// @ts-expect-error — the key of a table is a property of its rows.
export const keyedByNothing: TableDeclaration<OrderRow> = { table: 'orders', key: 'reference' };

export const declaredTables: TableDeclarations = ordersTables;
// @ts-expect-error — a table is declared, not only named.
export const namedTables: TableDeclarations = { orders: 'orders' };

declare const group: TableGroup<typeof ordersTables>;
export const createdOrders: Promise<OrderRow[]> = group.orders.created.since([]);
// @ts-expect-error — an undeclared table does not exist.
void group.refunds;

declare const keyedFacets: Facets<{ readonly key: 'orderId' }, OrderRow>;
declare const keylessFacets: Facets<TableDeclaration<OrderRow>, OrderRow>;
export const updatedOrders: Promise<{ before: OrderRow; after: OrderRow }[]> = keyedFacets.updated.since([]);
// @ts-expect-error — without a key, no row is known to be the same.
void keylessFacets.updated;

export const completedSeed: SeedOptions<OrderRow> = { defaults: (entry) => ({ status: entry.total === 0 ? 'DRAFT' : 'PLACED' }) };
// @ts-expect-error — a default has the type of the property it fills.
export const mistypedSeed: SeedOptions<OrderRow> = { defaults: { total: 'three' } };

export const ordersDatabase: SqlDatabaseDeclaration<typeof ordersTables> = { name: 'db:orders', database: 'orders', tables: ordersTables };
// @ts-expect-error — a view of rows declares tables.
export const databaseWithoutTables: SqlDatabaseDeclaration<typeof ordersTables> = { name: 'db:orders' };

export const productsDatabase: DocumentDatabaseDeclaration<typeof ordersTables> = { name: 'db:products', collections: ordersTables };
// @ts-expect-error — a view of documents declares collections, not tables.
export const documentsInTables: DocumentDatabaseDeclaration<typeof ordersTables> = { name: 'db:products', tables: ordersTables };

export const renamedColumns: Columns<OrderRow> = { orderId: 'order_id' };
// @ts-expect-error — a column stores a property of the row.
export const columnOfNoProperty: Columns<OrderRow> = { reference: 'order_reference' };

export const columnFamilies: readonly ColumnType[] = ['string', 'number', 'boolean', 'json', 'date'];
// @ts-expect-error — a cell is read by its family, not by the type the engine writes.
export const engineColumnType: ColumnType = 'varchar';

export const typedColumns: ColumnTypes<OrderRow> = { total: 'number' };
// @ts-expect-error — only a property of the row has a column type.
export const typeOfNoProperty: ColumnTypes<OrderRow> = { reference: 'string' };

export const cells: CellTable = { hashes: () => [{ orderId: 'A-1', total: '3' }] };
// @ts-expect-error — a cell is a text.
export const numericCells: CellTable = { hashes: () => [{ orderId: 'A-1', total: 3 }] };

export const rowKeys: readonly RowKey<OrderRow>[] = ['orderId', ['orderId', 'status']];
// @ts-expect-error — a row is identified by its own properties.
export const unknownRowKey: RowKey<OrderRow> = ['orderId', 'reference'];

export const writtenValues: RowValues = { orderId: 'A-1', payload: { gift: true } };
// @ts-expect-error — the values of a row are named by their columns.
export const unnamedValues: RowValues = 'A-1';

export const placedOnly: Where = { status: 'PLACED', 'payload.total': 3, cancelledAt: null };
// @ts-expect-error — a filter is an equality with one value.
export const severalStatuses: Where = { status: ['PLACED', 'SHIPPED'] };

const cartKeys = { carts: cacheKeys<CartValue>('cart:*') };

export const cartsCache: CacheDeclaration<typeof cartKeys> = { name: 'cache:carts', cache: 'sessions', keys: cartKeys };
// @ts-expect-error — a cache view declares its key patterns.
export const cacheWithoutKeys: CacheDeclaration<typeof cartKeys> = { name: 'cache:carts' };

export const cartPattern: KeysDeclaration<CartValue> = { pattern: 'cart:*' };
// @ts-expect-error — keys are declared by their pattern.
export const keysWithoutPattern: KeysDeclaration<CartValue> = {};

export const declaredKeys: KeysDeclarations = cartKeys;
// @ts-expect-error — a key pattern is declared, not only written.
export const writtenKeys: KeysDeclarations = { carts: 'cart:*' };

declare const cartsGroup: KeysGroup<typeof cartKeys>;
export const createdCarts: Promise<KeyEntry<CartValue>[]> = cartsGroup.carts.created.since([]);
// @ts-expect-error — an undeclared key pattern does not exist.
void cartsGroup.sessions;

export const observedCarts: KeysObservable<CartValue> = CacheSystem.create({ name: 'cache:carts', keys: cartKeys }).keys.carts;
// @ts-expect-error — the value of a key has the declared type.
export const cartsAsNumbers: KeysObservable<number> = observedCarts;

export const aliceCart: KeyEntry<CartValue> = { key: 'cart:alice', value: { items: 'mug' } };
// @ts-expect-error — an entry gives its key beside its value.
export const cartOfNobody: KeyEntry<CartValue> = { value: { items: 'mug' } };

export const redisValues: readonly CacheValue[] = ['mug', { items: 'mug' }, ['mug', 'lamp']];
// @ts-expect-error — Redis keeps texts only.
export const numericCacheValue: CacheValue = 3;

export const shortLived: SetOptions = { ttlMs: 200 };
// @ts-expect-error — a time to live is a number of milliseconds.
export const spelledTimeToLive: SetOptions = { ttlMs: '200ms' };
