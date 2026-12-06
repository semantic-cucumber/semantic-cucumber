import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installSutCallCapture, listenToOutgoingRequests, SutCallRecorder, type SutCall } from '../../../../src/runtime/observation/touches/sut-calls';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((_request, response) => response.end('{}'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const viaHttp = (method: string, path: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const outgoing = request(`${baseUrl}${path}`, { method }, (response) => {
      response.resume();
      response.on('end', resolve);
    });
    outgoing.on('error', reject);
    outgoing.end();
  });

describe('listenToOutgoingRequests', () => {
  // A step written before the library calls the application with its own client.
  it('sees a request sent through the http module, as axios and supertest do', async () => {
    const seen: string[] = [];
    const stop = listenToOutgoingRequests((method, origin, path) => seen.push(`${method} ${origin}${path}`));

    await viaHttp('POST', '/v1/order?limit=2');
    stop();

    expect(seen).toEqual([`POST ${baseUrl}/v1/order?limit=2`]);
  });

  it('sees a request sent through fetch', async () => {
    const seen: string[] = [];
    const stop = listenToOutgoingRequests((method, _origin, path) => seen.push(`${method} ${path}`));

    await (await fetch(`${baseUrl}/v1/checkout`)).text();
    stop();

    expect(seen).toEqual(['GET /v1/checkout']);
  });

  it('sees nothing once stopped', async () => {
    const seen: string[] = [];
    listenToOutgoingRequests((method) => seen.push(method))();

    await viaHttp('GET', '/v1/order');

    expect(seen).toEqual([]);
  });
});

describe('SutCallRecorder', () => {
  const recorder = (): SutCallRecorder => new SutCallRecorder('http://localhost:8080');

  it('keeps a call to the application made while a When runs, without its query', () => {
    const calls = recorder();
    calls.during(true);
    calls.accept('get', 'http://localhost:8080', '/v1/order/s1?limit=2');

    expect(calls.take()).toEqual([{ method: 'GET', path: '/v1/order/s1' }]);
  });

  it('leaves out a call made while a Given or a Then runs', () => {
    const calls = recorder();
    calls.during(false);
    calls.accept('POST', 'http://localhost:8080', '/v1/order');

    expect(calls.take()).toEqual([]);
  });

  it('leaves out a call to another origin, a stub server for instance', () => {
    const calls = recorder();
    calls.during(true);
    calls.accept('POST', 'http://localhost:9090', '/__admin/mappings');

    expect(calls.take()).toEqual([]);
  });

  it('takes 127.0.0.1 for localhost, the same application', () => {
    const calls = recorder();
    calls.during(true);
    calls.accept('GET', 'http://127.0.0.1:8080', '/v1/order');

    expect(calls.take()).toEqual([{ method: 'GET', path: '/v1/order' }]);
  });

  it('gives each call once, then starts afresh for the next scenario', () => {
    const calls = recorder();
    calls.during(true);
    calls.accept('GET', 'http://localhost:8080', '/v1/order');
    calls.accept('GET', 'http://localhost:8080', '/v1/order');

    expect(calls.take()).toHaveLength(1);
    expect(calls.take()).toEqual([]);
  });
  it('keeps nothing until it knows the application’s address, given later by an infra built once its containers run', () => {
    const calls = new SutCallRecorder();
    calls.during(true);
    calls.accept('GET', 'http://localhost:3011', '/orders');
    calls.aimAt('http://localhost:3011');
    calls.accept('GET', 'http://localhost:3011', '/orders/o-1');

    expect(calls.take()).toEqual([{ method: 'GET', path: '/orders/o-1' }]);
  });
});

describe('installSutCallCapture', () => {
  it('records the calls of the When steps, handed over at the end of each step', async () => {
    let beforeStep: ((parameter: never) => void | Promise<void>) | undefined;
    let afterStep: ((parameter: never) => void | Promise<void>) | undefined;
    const recorded: SutCall[][] = [];
    const calls = new SutCallRecorder('http://localhost:8080');
    installSutCallCapture({
      recorder: calls,
      beforeStep: (handler) => (beforeStep = handler as never),
      afterStep: (handler) => (afterStep = handler as never),
      record: (_scenario, taken) => recorded.push([...taken]),
    });
    const step = async (type: string, path: string): Promise<void> => {
      const parameter = { pickleStep: { type }, pickle: { name: 'a scenario', uri: 'features/a.feature', astNodeIds: [] } } as never;
      await beforeStep?.(parameter);
      calls.accept('GET', 'http://localhost:8080', path);
      await afterStep?.(parameter);
    };

    await step('Context', '/v1/setup');
    await step('Action', '/v1/checkout');
    await step('Outcome', '/v1/check');

    expect(recorded).toEqual([[{ method: 'GET', path: '/v1/checkout' }]]);
  });
});
