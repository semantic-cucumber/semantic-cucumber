import { afterEach, describe, expect, it, vi } from 'vitest';
import { back } from '../../src';
import { MessageBusDriver } from '../../src/bus/message-bus.driver';
import { CacheDriver } from '../../src/cache/cache.driver';
import { DocumentDriver } from '../../src/document/document.driver';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import { PushDriver } from '../../src/push/push.driver';
import { SqlDriver } from '../../src/sql/sql.driver';
import type { Adapters } from '../../src/adapters';
import { cacheDriver, documentDriver, httpDriver, busDriver, sqlDriver, forgetDrivers } from '../../src/internal';
import { pushDriver } from '../../src/internal';

const fakePushClient: Adapters.PushClient = { async open() {}, async close() {} };

// `activate()` fills the global registry: each test starts from an empty one, or a driver leaks into the next.
afterEach(() => forgetDrivers());

const dbConfig = { url: 'mysql://u:p@localhost:3306/d' };

describe('back() registers the drivers of its families', () => {
  // The builder is pure: building connects nothing, only `activate()` registers.
  it('registers nothing until activate() is called', () => {
    back().withDatabase(dbConfig);
    expect(() => sqlDriver()).toThrow(/No database \(the default one\)/);
  });

  it('withDatabase registers the sql driver, which the system finds by family', () => {
    back().withDatabase(dbConfig).activate();
    expect(sqlDriver()).toBeInstanceOf(SqlDriver);
  });

  it('withExternalApis registers the http driver (WireMock)', () => {
    back().withExternalApis({ mockUrl: 'http://localhost:8081' }).activate();
    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
  });

  it('withBus registers the default bus, on the engine its URL names', () => {
    back().withBus({ url: 'kafka://localhost:9094', groupId: 'g' }).activate();
    expect(busDriver()).toBeInstanceOf(MessageBusDriver);
  });

  it('withBus registers a named bus beside the default one', () => {
    back().withBus({ url: 'kafka://localhost:9094' }).withBus('audit', { url: 'amqp://localhost:5672', exchange: 'audit' }).activate();
    expect(busDriver('audit')).not.toBe(busDriver());
  });

  it('refuses a second withExternalApis rather than replacing the first, naming both and the mount point a second mock server needs', () => {
    const declaringTwice = () => back().withExternalApis({ mockUrl: 'http://mock-a:8081' }).withExternalApis({ mockUrl: 'http://mock-b:8082' });
    expect(declaringTwice).toThrow(/withExternalApis is declared twice[\s\S]*http:\/\/mock-a:8081[\s\S]*http:\/\/mock-b:8082/);
    expect(declaringTwice).toThrow(/mocks\.mountPoints/);
    expect(declaringTwice).not.toThrow(/tell them apart by their paths/);
  });

  it('withBus refuses a bus declared twice under the same name', () => {
    expect(() => back().withBus({ url: 'kafka://a:9092' }).withBus({ url: 'amqp://b:5672' })).toThrow(/The default bus is declared twice/);
  });

  it('withPush registers the push driver from the client the corpus gives', () => {
    back().withPush(fakePushClient).activate();
    expect(pushDriver()).toBeInstanceOf(PushDriver);
  });

  it('refuses a second withPush rather than replacing the first channel', () => {
    expect(() => back().withPush(fakePushClient).withPush('websocket', { url: 'ws://localhost:8080' })).toThrow(/withPush is declared twice/);
  });

  it('accumulates several families in one activate', () => {
    back().withDatabase(dbConfig).withExternalApis({ mockUrl: 'http://localhost:8081' }).activate();
    expect(sqlDriver()).toBeInstanceOf(SqlDriver);
    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
  });
});

describe('back() declared family after family', () => {
  it('keeps every family declared before the last one', () => {
    back()
      .withExternalApis({ mockUrl: 'http://localhost:8081' })
      .withDatabase(dbConfig)
      .withCache({ url: 'redis://localhost:6379' })
      .withBus({ url: 'kafka://localhost:9094' })
      .withPush(fakePushClient)
      .activate();

    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
    expect(sqlDriver()).toBeInstanceOf(SqlDriver);
    expect(cacheDriver()).toBeInstanceOf(CacheDriver);
    expect(busDriver()).toBeInstanceOf(MessageBusDriver);
    expect(pushDriver()).toBeInstanceOf(PushDriver);
  });
});

describe('back() is immutable', () => {
  it('a .withX returns a new adapter, the original unchanged', () => {
    const bare = back();
    const withDb = bare.withDatabase(dbConfig);

    expect(withDb).not.toBe(bare);
    bare.activate();
    expect(() => sqlDriver()).toThrow(/No database/);
  });
});

describe('the URL of a database chooses its engine, inside the model of the view', () => {
  it('drives MySQL and Postgres alike, as rows', () => {
    back().withDatabase({ url: 'mysql://u:p@db:3306/shop' }).withDatabase('audit', { url: 'postgres://u:p@db:5432/audit' }).activate();

    expect(sqlDriver().engine).toBe('mysql');
    expect(sqlDriver('audit').engine).toBe('postgres');
  });

  it('holds a mongodb:// database as documents', () => {
    back().withDatabase({ url: 'mongodb://localhost:27017/catalog' }).activate();

    expect(documentDriver()).toBeInstanceOf(DocumentDriver);
  });

  it('refuses an engine it does not know, naming the supported schemes', () => {
    expect(() => back().withDatabase({ url: 'oracle://db/shop' })).toThrow(/No engine for "oracle:\/\/" URLs.*mysql:\/\/.*postgres:\/\//);
  });

  it('says that a view reads the wrong model, rather than which driver is missing', () => {
    back().withDatabase({ url: 'mongodb://localhost:27017/catalog' }).activate();

    expect(() => sqlDriver(undefined, 'db:stock')).toThrow(
      'The database (the default one) holds documents, but the view "db:stock" reads rows. Declare the view with Systems.DocumentDatabase, or point it at a database of rows.',
    );
  });

  it('names the instance a view asked for and the gesture that declares it', () => {
    back().withDatabase(dbConfig).activate();

    expect(() => sqlDriver('audit', 'db:audit')).toThrow(
      `No database "audit" in the infra, needed by the view "db:audit". Declare it in the infra given to initSemantics({ infra }): back().withDatabase('audit', { url }).`,
    );
  });

  it('refuses a database declared twice under the same name, whatever its model', () => {
    expect(() => back().withDatabase(dbConfig).withDatabase(dbConfig)).toThrow(/The default database is declared twice/);
    expect(() => back().withDatabase('audit', dbConfig).withDatabase('audit', { url: 'mongodb://h/a' })).toThrow(
      /The database "audit" is declared twice/,
    );
  });

  it('declares caches by URL, named like databases', () => {
    back().withCache({ url: 'redis://localhost:6379' }).withCache('sessions', { url: 'redis://localhost:6380' }).activate();

    expect(cacheDriver()).toBeInstanceOf(CacheDriver);
    expect(cacheDriver('sessions')).not.toBe(cacheDriver());
    expect(() => cacheDriver('other', 'cache:other')).toThrow(/No cache "other" in the infra, needed by the view "cache:other".*withCache\('other', /);
  });
});

describe('back() carries the outgoing transport (how the library calls the SUT)', () => {
  // A custom send keeps sending; the address only tells the application's calls from the others.
  it('keeps a custom send as the transport and gives the address next to it', () => {
    const send = vi.fn();
    const infra = back({ send, baseUrl: 'http://sut:8080' });

    expect(infra.sendRequest).toBe(send);
    expect(infra.baseUrl).toBe('http://sut:8080');
  });

  it('gives no address for a send alone, a service called in the process', () => {
    expect(back({ send: vi.fn() }).baseUrl).toBeUndefined();
  });

  it('keeps the address through the families added after it', () => {
    expect(back({ send: vi.fn(), baseUrl: 'http://sut:8080' }).withExternalApis({ mockUrl: 'http://mock' }).baseUrl).toBe('http://sut:8080');
  });

  it('back({ baseUrl }) carries the sendRequest as a baseUrl shorthand', () => {
    expect(back({ baseUrl: 'http://sut:8080' }).sendRequest).toEqual({ baseUrl: 'http://sut:8080' });
  });

  it('back({ send }) carries the custom function as it is (auth, headers)', () => {
    const send = async () => ({ status: 200, headers: {}, body: undefined });
    expect(back({ send }).sendRequest).toBe(send);
  });

  it('a bare back() has no transport, fine for a corpus that drives the calls itself', () => {
    expect(back().sendRequest).toBeUndefined();
  });
});

describe('back() carries the message transport of the emitting families', () => {
  it('has no publishMessage while no emitting family is wired', () => {
    expect(back().withDatabase(dbConfig).publishMessage).toBeUndefined();
  });

  it('withBus wires a publishMessage on the default bus', () => {
    expect(typeof back().withBus({ url: 'kafka://b:9092' }).publishMessage).toBe('function');
  });

  it('a named bus alone wires no publishMessage: events go out on the default bus', () => {
    expect(back().withBus('audit', { url: 'kafka://b:9092' }).publishMessage).toBeUndefined();
  });

  it('offers each named bus to the messages that name it, with its own factories', () => {
    const orders = (eventName: string, payload: unknown) => ({ type: eventName, payload });
    const infra = back().withBus({ url: 'kafka://a:9092' }).withBus('audit', { url: 'kafka://b:9092', messageFactories: { orders } });

    expect(Object.keys(infra.namedBuses)).toEqual(['audit']);
    expect(infra.namedBuses['audit']!.messageFactories).toEqual({ orders });
    expect(typeof infra.namedBuses['audit']!.publishMessage).toBe('function');
  });

  // The format of a message is its producer's, declared where its channel is.
  it('carries the message factories of the default bus, the one events go out on', () => {
    const orders = (eventName: string, payload: unknown) => ({ type: eventName, payload });

    expect(back().withBus({ url: 'kafka://b:9092', messageFactories: { orders } }).messageFactories).toEqual({ orders });
    expect(back().withBus('audit', { url: 'kafka://b:9092', messageFactories: { orders } }).messageFactories).toBeUndefined();
  });
});
