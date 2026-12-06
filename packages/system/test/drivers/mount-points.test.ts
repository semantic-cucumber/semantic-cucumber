import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { everyMockedCall, httpDriverFor, mockMappingIds, mountAddressOf, useMountPoints } from '../../src/drivers/mounted-drivers';
import type { ExternalApiDriver, RecordedRequest, StubDefinition } from '../../src/http/external-api.driver';
import { MountedApiDriver, mountPointProblems, resolvedMount } from '../../src/drivers/mount-points';
import { recordedRequest } from '../../src/http/external-api.driver';
import { ApiCalls } from '../../src/http/api-calls';

describe('where a mount point puts a backend’s mocks', () => {
  it('reads a path as a prefix under the shared mock server', () => {
    expect(resolvedMount('/catalog')).toEqual({ server: undefined, prefix: '/catalog' });
    expect(resolvedMount('/catalog/')).toEqual({ server: undefined, prefix: '/catalog' });
  });

  it('reads a URL as another mock server, its path as the prefix there', () => {
    expect(resolvedMount('http://localhost:9092')).toEqual({ server: 'http://localhost:9092', prefix: '' });
    expect(resolvedMount('http://localhost:9092/payments/')).toEqual({ server: 'http://localhost:9092', prefix: '/payments' });
  });
});

describe('the mount points refused before anything runs', () => {
  it('refuses a mount point without its address: a configuration missing "at" names its backend instead of crashing', () => {
    expect(mountPointProblems({ catalog: undefined, payments: 42 })).toEqual([
      { kind: 'missingAt', backend: 'catalog' },
      { kind: 'missingAt', backend: 'payments' },
    ]);
  });

  it('refuses a path without its leading slash, a query, a fragment', () => {
    expect(mountPointProblems({ catalog: 'catalog', payments: '/payments?x=1', carrier: '/carrier#a' })).toEqual([
      { kind: 'neitherPathNorUrl', backend: 'catalog', at: 'catalog' },
      { kind: 'queryOrFragment', backend: 'payments', at: '/payments?x=1' },
      { kind: 'queryOrFragment', backend: 'carrier', at: '/carrier#a' },
    ]);
  });

  it('refuses a URL that no URL parser can read, instead of crashing on it', () => {
    expect(mountPointProblems({ carrier: 'http://' })).toEqual([{ kind: 'neitherPathNorUrl', backend: 'carrier', at: 'http://' }]);
  });

  it('refuses two prefixes on one mock server when one holds the other: a call under both cannot be told apart', () => {
    expect(mountPointProblems({ catalog: '/catalog', prices: '/catalog/v2' })).toEqual([
      { kind: 'nested', outer: 'catalog', outerPrefix: '/catalog', inner: 'prices', innerPrefix: '/catalog/v2' },
    ]);
  });

  it('refuses the root of a mock server beside another mount point on it, however the root is written', () => {
    expect(mountPointProblems({ carrier: 'http://localhost:9198', tracking: 'http://localhost:9198/tracking' })).toEqual([
      { kind: 'nested', outer: 'carrier', outerPrefix: '/', inner: 'tracking', innerPrefix: '/tracking' },
    ]);
    expect(mountPointProblems({ carrier: 'http://localhost:9198', tracking: 'http://localhost:9198/' })).toEqual([
      { kind: 'nested', outer: 'carrier', outerPrefix: '/', inner: 'tracking', innerPrefix: '/' },
    ]);
  });

  it('refuses the root of the shared mock server: a backend without a mount point is already there', () => {
    expect(mountPointProblems({ catalog: '/', payments: '//' })).toEqual([
      { kind: 'sharedRoot', backend: 'catalog', at: '/' },
      { kind: 'sharedRoot', backend: 'payments', at: '//' },
    ]);
  });

  it('accepts the same path on two mock servers, and two paths side by side', () => {
    expect(mountPointProblems({ catalog: '/catalog', payments: '/payments', carrier: 'http://localhost:9093/catalog' })).toEqual([]);
  });
});

class RecordingDriver implements ExternalApiDriver {
  readonly stubs: StubDefinition[] = [];
  journal: RecordedRequest[] = [];
  held: Readonly<Record<string, unknown>>[] = [];
  async mappings(): Promise<readonly Readonly<Record<string, unknown>>[]> {
    return this.held;
  }
  async loadBaseline(): Promise<void> {}
  async stub(stub: StubDefinition): Promise<void> {
    this.stubs.push(stub);
  }
  placed(name: string): unknown {
    return name;
  }
  async recorded(): Promise<RecordedRequest[]> {
    return this.journal;
  }
  async everything(): Promise<RecordedRequest[]> {
    return this.journal;
  }
}

const call = (url: string): RecordedRequest => (recordedRequest({ url, method: 'POST', bodyText: '' }));

describe('a backend mocked under its mount point', () => {
  const stub: StubDefinition = { name: 'catalog:products:getToken', match: { method: 'POST', path: '/oauth/token' }, response: { status: 200 } };

  it('places its mocks under the prefix, the operation still declaring its own route', async () => {
    const shared = new RecordingDriver();

    await new MountedApiDriver(shared, '/catalog').stub(stub);

    expect(shared.stubs).toEqual([{ ...stub, match: { method: 'POST', path: '/catalog/oauth/token' } }]);
  });

  it('reads only the calls under its prefix, the prefix taken off, as WireMock and the browser write them', async () => {
    const shared = new RecordingDriver();
    shared.journal = [call('/catalog/oauth/token?grant=client'), call('/payments/oauth/token'), call('http://localhost:4200/catalog/products/42'), call('/catalogue/x')];

    expect((await new MountedApiDriver(shared, '/catalog').everything()).map(({ url }) => url)).toEqual([
      '/oauth/token?grant=client',
      'http://localhost:4200/products/42',
    ]);
  });

  it('keeps beside each call the address the application called, which the report shows', async () => {
    const shared = new RecordingDriver();
    shared.journal = [call('/catalog/oauth/token?grant=client'), call('http://localhost:4200/catalog/products/42')];

    expect((await new MountedApiDriver(shared, '/catalog').everything()).map(({ calledUrl }) => calledUrl)).toEqual([
      '/catalog/oauth/token?grant=client',
      'http://localhost:4200/catalog/products/42',
    ]);
  });

  // One body the service sends wrong must not take the whole journal of a mounted backend down with it.
  it('reads a call whose body is not the JSON it announces, failing only when that body is read', async () => {
    const shared = new RecordingDriver();
    shared.journal = [recordedRequest({ url: '/catalog/products', method: 'POST', bodyText: '{oops', contentType: 'application/json' }), call('/catalog/oauth/token')];

    const calls = await new MountedApiDriver(shared, '/catalog').everything();

    expect(calls.map(({ url }) => url)).toEqual(['/products', '/oauth/token']);
    expect(() => calls[0]!.body).toThrow(/not JSON/);
  });

  it('reads every call of a mock server of its own, unchanged', async () => {
    const own = new RecordingDriver();
    own.journal = [call('/oauth/token')];

    expect(await new MountedApiDriver(own, '').recorded('catalog:products:getToken')).toEqual([call('/oauth/token')]);
  });
});

describe('the mock server each backend reads, once mount points are declared', () => {
  const stub: StubDefinition = { name: 'catalog:products:getToken', match: { method: 'POST', path: '/oauth/token' }, response: { status: 200 } };

  afterEach(() => {
    forgetDrivers();
    useMountPoints({});
  });

  it('gives a mounted backend its prefix on the shared server, and leaves the others at its root', async () => {
    const shared = new RecordingDriver();
    useDrivers({ http: shared });
    useMountPoints({ catalog: '/catalog' });

    await httpDriverFor('catalog').stub(stub);
    await httpDriverFor('payments').stub(stub);

    expect(shared.stubs.map(({ match }) => match.path)).toEqual(['/catalog/oauth/token', '/oauth/token']);
    expect([mountAddressOf('catalog'), mountAddressOf('payments')]).toEqual(['/catalog', '']);
  });

  it('gives the calls since a mark on each server, every one having a history of its own (d20)', async () => {
    const shared = new RecordingDriver();
    shared.journal = [call('/catalog/oauth/token'), call('/oauth/token')];
    useDrivers({ http: shared });
    useMountPoints({ catalog: '/catalog' });
    const calls = new ApiCalls();

    const mark = await calls.mark();
    shared.journal = [...shared.journal, call('/payments/p1'), call('/catalog/products/42')];

    expect((await calls.since(mark)).map(({ url, mountedAt }) => `${url} ${mountedAt ?? ''}`.trim())).toEqual(['/payments/p1', '/products/42 /catalog']);
  });

  it('reads every mocked call though one body is not the JSON it announces, that body failing only when read', async () => {
    const shared = new RecordingDriver();
    shared.journal = [recordedRequest({ url: '/catalog/products', method: 'POST', bodyText: '{oops', contentType: 'application/json' }), call('/catalog/oauth/token')];
    useDrivers({ http: shared });
    useMountPoints({ catalog: '/catalog' });

    const calls = await everyMockedCall();

    expect(calls.map(({ url, mountedAt }) => `${url} ${mountedAt}`)).toEqual(['/products /catalog', '/oauth/token /catalog']);
    expect(() => calls[0]!.body).toThrow(/not JSON/);
  });

  it('reads every call once, a mounted one without its prefix, as the routes the operations declare', async () => {
    const shared = new RecordingDriver();
    shared.journal = [call('/catalog/oauth/token'), call('/oauth/token'), call('/catalog/products/42')];
    useDrivers({ http: shared });
    useMountPoints({ catalog: '/catalog' });

    expect((await everyMockedCall()).map(({ url }) => url)).toEqual(['/oauth/token', '/oauth/token', '/products/42']);
  });

  it('gives the ids of the mappings on the shared server, a mounted backend reading the same ones', async () => {
    const shared = new RecordingDriver();
    shared.held = [{ id: 'static-1' }, { id: 'static-2' }, { name: 'without an id' }];
    useDrivers({ http: shared });
    useMountPoints({ catalog: '/catalog' });

    expect([...(await mockMappingIds())].sort()).toEqual(['static-1', 'static-2']);
  });
});

describe('the calls a backend on a mock server of its own received, without a shared one (d20)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    useMountPoints({});
    await new Promise<void>((resolve) => (server === undefined ? resolve() : server.close(() => resolve())));
  });

  it('are read from its own server, marked with its address', async () => {
    server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ requests: [{ request: { method: 'POST', url: '/payments/p1' } }] }));
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    useMountPoints({ payments: address });

    expect((await everyMockedCall()).map(({ method, url, mountedAt }) => `${method} ${url} ${mountedAt}`)).toEqual([`POST /payments/p1 ${address}`]);
  });

  it('give the ids of the mappings on its own server too', async () => {
    server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ mappings: [{ id: 'own-1' }] }));
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    useMountPoints({ payments: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });

    expect([...(await mockMappingIds())]).toEqual(['own-1']);
  });
});

