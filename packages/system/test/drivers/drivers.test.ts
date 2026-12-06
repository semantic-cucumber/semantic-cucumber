import { afterEach, describe, expect, it } from 'vitest';
import { Drivers, MessageBusDriver, DocumentDriver, SqlDriver, WiremockDriver, documentDriver, httpDriver, busDriver, sqlDriver, useDrivers } from '../../src';

// Factories plug nothing in: each test that calls `use` must start from an empty registry, or a driver leaks into
// the next one.
afterEach(() => Drivers.forget());

describe('the Drivers factories', () => {
  // Clients are lazy, so building connects nothing and loads no native driver.
  it('wiremock builds a WiremockDriver', () => {
    expect(Drivers.wiremock('http://localhost:9090')).toBeInstanceOf(WiremockDriver);
  });

  it('document builds a DocumentDriver on the engine its URL names', () => {
    expect(Drivers.document('mongodb://localhost:27017/test')).toBeInstanceOf(DocumentDriver);
  });

  it('bus builds a MessageBusDriver on the engine its URL names, prefix included', () => {
    expect(Drivers.bus({ url: 'kafka://localhost:9094', groupId: 'g', topicPrefix: 'shop' }).topicName('inventory')).toBe('shop.inventory');
    expect(Drivers.bus({ url: 'amqp://guest:guest@localhost:5672', exchange: 'shop' })).toBeInstanceOf(MessageBusDriver);
  });

  it('bus refuses a URL that names another model, and says where it goes', () => {
    expect(() => Drivers.bus({ url: 'redis://localhost:6379' })).toThrow(/names a cache \(redis\).*withCache/);
  });

  it('sql builds a SqlDriver on the engine its URL names', () => {
    expect(Drivers.sql('mysql://u:p@localhost:3306/d').engine).toBe('mysql');
    expect(Drivers.sql('postgres://u:p@localhost:5432/d').engine).toBe('postgres');
    expect(Drivers.sql('postgresql://u:p@localhost:5432/d')).toBeInstanceOf(SqlDriver);
  });

  it('sql sends a mongodb:// URL to the document driver', () => {
    expect(() => Drivers.sql('mongodb://localhost:27017/d')).toThrow(/names a document database \(mongo\), which Drivers\.sql does not take/);
  });
});

describe('useDrivers / Drivers.forget', () => {
  // `useDrivers` is the only channel through which a system finds its driver, by family.
  it('plugs in a driver the system finds by its family', () => {
    const http = Drivers.wiremock('http://localhost:9090');
    useDrivers({ http });

    expect(httpDriver()).toBe(http);
  });

  it('plugs in several families at once', () => {
    const mongo = Drivers.document('mongodb://localhost:27017/test');
    const bus = Drivers.bus({ url: 'kafka://localhost:9094' });
    useDrivers({ document: { default: mongo }, bus: { default: bus } });

    expect(documentDriver()).toBe(mongo);
    expect(busDriver()).toBe(bus);
  });

  it('forget drops the plugged drivers', () => {
    useDrivers({ sql: { default: Drivers.sql('mysql://u:p@h:3306/d') } });
    Drivers.forget();

    expect(() => sqlDriver()).toThrow(/No database/);
  });
});

describe('the Drivers namespace', () => {
  it('no longer lets a corpus register drivers: that is the infra’s job', () => {
    expect('use' in Drivers).toBe(false);
  });
});
