import { describe, expect, it } from 'vitest';
import { derived, Operation, pushMessage, storageKey, Systems, table, together, topic, collection, cacheKeys, indexedStore } from '../../src';
import { BrowserDriver } from '../../src/browser/browser.driver';
import type { BrowserClient } from '../../src/browser/browser-client';
import { isBuiltBySemanticCucumber } from '../../src/internal';

const database = Systems.SqlDatabase.create({ name: 'db:shop', tables: { orders: table('orders', { key: 'id' }) } });
const documents = Systems.DocumentDatabase.create({ name: 'docs:shop', collections: { reviews: collection('reviews') } });
const cache = Systems.Cache.create({ name: 'cache:shop', keys: { carts: cacheKeys('cart:*') } });
const bus = Systems.MessageBus.create({ name: 'bus:shop', topics: { orders: topic('orders') } });
const channel = Systems.PushChannel.create({ name: 'push:shop', messages: { shipped: pushMessage('orderShipped') } });
const storage = Systems.BrowserStorage.create({ name: 'storage:shop', area: 'localStorage', keys: { cart: storageKey('cart') } });
const local = Systems.BrowserDatabase.create({ name: 'idb:shop', databaseName: 'shop', stores: { notes: indexedStore('notes') } });
const operations = { placeOrder: Operation.command({ description: 'Place an order', match: { method: 'POST', path: '/orders' } }) };
const api = Systems.ExternalApi.create({ name: 'inventory', operations });
const mailbox = Systems.Mailbox.create({ name: 'mail:outbox', operations });

const browser = BrowserDriver.of({} as BrowserClient);

describe('what the library builds', () => {
  it.each([
    ['a SQL view', () => database],
    ['a table', () => database.tables.orders],
    ['a facet of a table', () => database.tables.orders.created],
    ['a document view', () => documents],
    ['a collection', () => documents.collections.reviews],
    ['a cache view', () => cache],
    ['a key pattern', () => cache.keys.carts],
    ['a bus', () => bus],
    ['a topic', () => bus.topics.orders],
    ['a push channel', () => channel],
    ['a pushed message', () => channel.messages.shipped],
    ['a browser storage', () => storage],
    ['a storage key', () => storage.keys.cart],
    ['a browser database', () => local],
    ['a store', () => local.stores.notes],
    ['an external API', () => api],
    ['an operation', () => api.placeOrder],
    ['a mailbox', () => mailbox],
    ['the route of the browser', () => browser.route()],
    ['the cookies of the browser', () => browser.cookies()],
    ['a derived slice', () => derived(bus.topics.orders, 'ids', (messages) => messages.length)],
    ['observables read together', () => together('both', database.tables.orders, bus.topics.orders)],
  ])('marks %s', (_what, build) => {
    expect(isBuiltBySemanticCucumber(build())).toBe(true);
  });

  it('knows a mark another copy of the package set', () => {
    expect(isBuiltBySemanticCucumber({ [Symbol.for('@semantic-cucumber/built-by-the-library')]: true })).toBe(true);
  });

  it('leaves unmarked what reads an object written by hand together with its own', () => {
    const counter = { name: 'counter', form: 'journal' as const, mark: async () => 0, since: async () => 0 };

    expect(isBuiltBySemanticCucumber(together('both', bus.topics.orders, together('inner', counter as never)))).toBe(false);
  });
});
