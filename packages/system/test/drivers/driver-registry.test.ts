import { afterEach, describe, expect, it } from 'vitest';
import {
  useDrivers,
  forgetDrivers,
  resetDrivers,
  settleBuses,
  closeDrivers,
  sqlDriver,
  documentDriver,
  busDriver,
  httpDriver,
} from '../../src/drivers/driver-registry';
import type { SqlDriver } from '../../src/sql/sql.driver';
import type { DocumentDriver } from '../../src/document/document.driver';
import type { MessageBusDriver, Settling } from '../../src/bus/message-bus.driver';
import type { WiremockDriver } from '../../src/http/wiremock.driver';
import type { BrowserDriver } from '../../src/browser/browser.driver';

afterEach(() => forgetDrivers());

describe('driver-registry', () => {
  // The registry only holds and returns: it is the only channel through which a system gets its driver, with no
  // shared variable.
  it('returns the injected driver, by family', () => {
    const sql = {} as SqlDriver;
    const audit = {} as SqlDriver;
    const mongo = {} as DocumentDriver;
    const bus = {} as MessageBusDriver;
    const auditBus = {} as MessageBusDriver;
    const http = {} as WiremockDriver;

    useDrivers({ sql: { default: sql, audit }, document: { default: mongo }, bus: { default: bus, audit: auditBus }, http });

    expect(sqlDriver()).toBe(sql);
    expect(sqlDriver('audit')).toBe(audit);
    expect(documentDriver()).toBe(mongo);
    expect(busDriver()).toBe(bus);
    expect(busDriver('audit')).toBe(auditBus);
    expect(httpDriver()).toBe(http);
  });

  // Against false greens: a missing driver fails loudly, rather than an `undefined` that breaks later, far from its
  // cause.
  it('fails when a requested driver was not injected, naming who needs it', () => {
    useDrivers({});

    expect(() => sqlDriver(undefined, 'db:stock')).toThrow(/No database \(the default one\).*db:stock.*withDatabase\(\{ url \}\)/);
    expect(() => documentDriver(undefined, 'db:products')).toThrow(/No database \(the default one\).*db:products/);
    expect(() => busDriver(undefined, 'bus:stock')).toThrow(/No bus \(the default one\).*bus:stock.*withBus\(\{ url/);
    expect(() => httpDriver()).toThrow(/"http" driver injected.*ExternalApi/);
  });

  it('forgets the drivers, so a test does not contaminate the next', () => {
    useDrivers({ sql: { default: {} as SqlDriver } });
    forgetDrivers();

    expect(() => sqlDriver()).toThrow(/No database/);
  });

  // The library resets the browser state (storage, cookies) without the corpus writing a Before hook.
  describe('resetDrivers (auto-reset per scenario)', () => {
    it('resets the browser state when a browser driver is injected', async () => {
      let reset = 0;
      const browser = { resetState: async () => void (reset += 1) } as unknown as BrowserDriver;
      useDrivers({ browser });

      await resetDrivers();

      expect(reset).toBe(1);
    });

    it('does nothing when no browser driver is injected', async () => {
      useDrivers({});
      await expect(resetDrivers()).resolves.toBeUndefined();
    });

    it('forgets what the suite published on each bus: a scenario waits only for its own messages', async () => {
      let forgotten = 0;
      const bus = { forgetPublished: () => void (forgotten += 1) } as unknown as MessageBusDriver;
      useDrivers({ bus: { default: bus, audit: bus } });

      await resetDrivers();

      expect(forgotten).toBe(2);
    });
  });

  describe('settleBuses', () => {
    const settling = (answer: Settling, bounds: number[]) =>
      ({ settle: async (boundMs: number) => (bounds.push(boundMs), answer) }) as unknown as MessageBusDriver;

    it('waits for every bus within the same bound', async () => {
      const bounds: number[] = [];
      useDrivers({ bus: { default: settling('settled', bounds), audit: settling('settled', bounds) } });

      await expect(settleBuses(500)).resolves.toEqual({ late: [], unverified: [] });
      expect(bounds).toEqual([500, 500]);
    });

    it('tells the bus still late at its bound from the one that could not tell', async () => {
      useDrivers({ bus: { default: settling('settled', []), audit: settling('late', []), alerts: settling('unverified', []) } });

      await expect(settleBuses(500)).resolves.toEqual({ late: ['audit'], unverified: ['alerts'] });
    });

    it('has nothing to wait for without a bus', async () => {
      useDrivers({});

      await expect(settleBuses(500)).resolves.toEqual({ late: [], unverified: [] });
    });
  });

  // A connection left open outlives the stack the run tears down.
  it('closes every connection at the end of the run, even when one of them fails to', async () => {
    const closed: string[] = [];
    const driver = (name: string, fails = false) =>
      ({ close: async () => { closed.push(name); if (fails) throw new Error('already gone'); } }) as never;
    useDrivers({
      bus: { default: driver('bus') },
      cache: { default: driver('cache', true) },
      sql: { default: driver('sql') },
      document: { default: driver('document') },
      push: driver('push'),
      browser: driver('browser'),
    });

    await expect(closeDrivers()).resolves.toBeUndefined();

    // An open browser or push client keeps the process alive once the suite is over.
    expect(closed.sort()).toEqual(['browser', 'bus', 'cache', 'document', 'push', 'sql']);
  });
});
