import { describe, expect, it } from 'vitest';
import type { WiremockAdminClient } from '../../src/http/wiremock-admin-client';
import { WiremockDriver } from '../../src/http/wiremock.driver';

function fakeWiremock(stubs: Record<string, { url: string; method: string; body: unknown; headers?: Record<string, string> }[]>) {
  const asked: string[] = [];
  const posted: { path: string; body: unknown }[] = [];
  const updated: { path: string; body: unknown }[] = [];
  const deleted: string[] = [];
  const putFiles: { path: string; body: string }[] = [];
  /** Mappings a reset wiped without telling us. */
  const absent = new Set<string>();
  const ids: Record<string, string> = Object.fromEntries(Object.keys(stubs).map((name, index) => [name, `id-${index}`]));
  /** The suite reloads its mappings: same names, new identifiers. */
  const reload = (): void => {
    for (const name of Object.keys(ids)) ids[name] = `reloaded-${ids[name]}`;
  };

  const client: WiremockAdminClient = {
    async postJson<T>(path: string, body: unknown): Promise<T> {
      posted.push({ path, body });
      return { id: `posé-${posted.length}` } as T;
    },
    async putJson<T>(path: string, body: unknown): Promise<T> {
      updated.push({ path, body });
      if (absent.has(path)) throw new Error(`${path} a répondu 404 Not Found.`);
      return undefined as T;
    },
    async deleteJson<T>(path: string): Promise<T> {
      deleted.push(path);
      if (absent.has(path)) throw new Error(`${path} a répondu 404 Not Found.`);
      return undefined as T;
    },
    async getJson<T>(path: string): Promise<T> {
      asked.push(path);

      if (path === '/__admin/mappings') {
        return { mappings: Object.entries(ids).map(([name, id]) => ({ id, name })) } as T;
      }

      const id = new URL(`http://x${path}`).searchParams.get('matchingStub');
      const name = Object.keys(ids).find((key) => ids[key] === id) ?? '';
      return { requests: (stubs[name] ?? []).map((request) => ({ request })) } as T;
    },
    async putText(path: string, body: string): Promise<void> {
      putFiles.push({ path, body });
    },
  };

  return { client, asked, posted, updated, deleted, putFiles, absent, reload };
}

const mail = { url: '/mailer/v1/messages', method: 'POST', body: { to: 'alice@demo-shop.test' } };

describe('WiremockDriver', () => {
  it('returns the calls a stub received', async () => {
    const { client } = fakeWiremock({ 'mailer-send-confirmation': [mail] });

    const received = await WiremockDriver.of(client).recorded('mailer-send-confirmation');

    expect(received).toEqual([
      { url: '/mailer/v1/messages', method: 'POST', body: { to: 'alice@demo-shop.test' }, bodyText: '{"to":"alice@demo-shop.test"}', headers: {} },
    ]);
  });

  // Wiremock returns a JSON body already parsed; going back to text keeps it as it left, and one rule decodes it.
  // The fake returns `[/a, /b]`, the driver reverses them into chronological order.
  it('keeps the body as text, whatever shape it came in, and decodes it by the rule of a DocString', async () => {
    const { client } = fakeWiremock({
      stub: [
        { url: '/a', method: 'POST', body: 'déjà du texte' },
        { url: '/b', method: 'POST', body: null },
      ],
    });

    const received = await WiremockDriver.of(client).recorded('stub');

    expect(received.map((r) => r.bodyText)).toEqual(['', 'déjà du texte']);
    expect(received.map((r) => r.body)).toEqual([undefined, 'déjà du texte']);
  });

  it('reads the body by the Content-Type the journal carries: text under text/plain, an error under a JSON type that is not JSON', async () => {
    const { client } = fakeWiremock({
      stub: [
        { url: '/b', method: 'POST', body: 'pas du json', headers: { 'Content-Type': 'application/json' } },
        { url: '/a', method: 'POST', body: '{"looks":"json"}', headers: { 'content-type': 'text/plain; charset=utf-8' } },
      ],
    });

    const [asText, announcedJson] = await WiremockDriver.of(client).recorded('stub');

    expect(asText!.body).toBe('{"looks":"json"}');
    expect(() => announcedJson!.body).toThrow('The body is announced as application/json, but it is not JSON. It starts with "pas du json".');
    expect(announcedJson!.bodyText).toBe('pas du json');
  });

  it('keeps the headers the call was sent with, under lowercase names', async () => {
    const { client } = fakeWiremock({
      stub: [{ url: '/a', method: 'GET', body: null, headers: { Authorization: 'Bearer service-token', Host: 'inventory-api' } }],
    });

    const [call] = await WiremockDriver.of(client).recorded('stub');

    expect(call!.headers).toEqual({ authorization: 'Bearer service-token', host: 'inventory-api' });
  });

  // Wiremock orders its journal newest first. A `JournalObservable` is append-only (`since` = `slice(mark)`) and
  // needs it chronological; without the reversal `since` returned the old tail (a call of an earlier scenario, on the
  // wrong route) instead of the new call.
  it('restores the chronological order of the journal (Wiremock returns the newest first)', async () => {
    const { client } = fakeWiremock({
      stub: [
        { url: '/orders?reference=recent', method: 'GET', body: undefined },
        { url: '/orders?reference=ancien', method: 'GET', body: undefined },
      ],
    });

    const received = await WiremockDriver.of(client).recorded('stub');

    expect(received.map((r) => r.url)).toEqual([
      '/orders?reference=ancien',
      '/orders?reference=recent',
    ]);
  });

  // The served response is the other half of the exchange — what the app received.
  it('carries the served response, status and body, next to the request', async () => {
    const client: WiremockAdminClient = {
      async getJson<T>(): Promise<T> {
        return {
          requests: [
            { request: { url: '/orders/o1', method: 'GET' }, response: { status: 200, body: { status: 'paid' } } },
          ],
        } as T;
      },
      async postJson<T>(): Promise<T> {
        return {} as T;
      },
      async putJson<T>(): Promise<T> {
        return undefined as T;
      },
      async deleteJson<T>(): Promise<T> {
        return undefined as T;
      },
      async putText(): Promise<void> {},
    };

    const [call] = await WiremockDriver.of(client).everything();

    expect(call).toEqual({
      url: '/orders/o1',
      method: 'GET',
      body: undefined,
      bodyText: '',
      headers: {},
      responseStatus: 200,
      responseBody: { status: 'paid' },
      responseBodyText: '{"status":"paid"}',
    });
  });

  // An id changes on every reload, a name belongs to the project.
  it('resolves the stub name to its id, only once', async () => {
    const { client, asked } = fakeWiremock({ stub: [mail] });
    const driver = WiremockDriver.of(client);

    await driver.recorded('stub');
    await driver.recorded('stub');

    expect(asked.filter((path) => path === '/__admin/mappings')).toHaveLength(1);
  });

  it('asks for the ids again when the project reloads its stubs', async () => {
    const { client, asked } = fakeWiremock({ stub: [mail] });
    const driver = WiremockDriver.of(client);

    await driver.recorded('stub');
    driver.forget();
    await driver.recorded('stub');

    expect(asked.filter((path) => path === '/__admin/mappings')).toHaveLength(2);
  });

  // A suite that reloads its mappings in a Before gives them new identifiers under the same names.
  it('still observes a suite stub reloaded between two scenarios', async () => {
    const { client, reload } = fakeWiremock({ 'mailer-send-confirmation': [mail] });
    const driver = WiremockDriver.of(client);
    await driver.recorded('mailer-send-confirmation');

    reload();
    await driver.resetPlaced();

    expect(await driver.recorded('mailer-send-confirmation')).toHaveLength(1);
  });

  it('says what is loaded when the requested stub does not exist', async () => {
    const { client } = fakeWiremock({ 'mailer-send-confirmation': [] });

    await expect(WiremockDriver.of(client).recorded('inventory-reserve-stock')).rejects.toThrowError(
      /No mock named "inventory-reserve-stock".*mailer-send-confirmation/s,
    );
  });

  describe('a stub as an observable slice', () => {
    it('returns only the calls that appeared since the mark', async () => {
      const received = [mail];
      const { client } = fakeWiremock({ stub: received });
      const journal = WiremockDriver.of(client).journal('stub');

      const mark = await journal.mark();
      // Wiremock puts the newest at the head of the journal: `unshift` reproduces that real order, which is what
      // proves `since` returns the new call and not the old tail.
      received.unshift({ url: '/mailer/v1/messages', method: 'POST', body: { to: 'bob@demo-shop.test' } });

      const appeared = await journal.since(mark);

      expect(appeared).toHaveLength(1);
      expect(appeared[0]!.body).toEqual({ to: 'bob@demo-shop.test' });
    });

    it('is named after the stub', async () => {
      const { client } = fakeWiremock({ stub: [] });

      expect(WiremockDriver.of(client).journal('stub').name).toBe('http:stub');
    });
  });
});

describe('the shared fetch of the journal', () => {
  // Every operation is a system and takes a mark when a When block starts: without sharing, thirty operations would
  // make thirty round trips for the same answer.
  it('fetches only once for simultaneous reads', async () => {
    const { client, asked } = fakeWiremock({ stub: [mail] });
    const driver = WiremockDriver.of(client);

    await Promise.all([driver.everything(), driver.everything(), driver.everything()]);

    expect(asked.filter((path) => path === '/__admin/requests')).toHaveLength(1);
  });

  // Reads apart in time share nothing, or a Then waiting for asynchronous work would always see the same answer.
  it('fetches again for a later read', async () => {
    const { client, asked } = fakeWiremock({ stub: [mail] });
    const driver = WiremockDriver.of(client);

    await driver.everything();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await driver.everything();

    expect(asked.filter((path) => path === '/__admin/requests')).toHaveLength(2);
  });
});

describe('the stub a scenario sets', () => {
  const stub = {
    name: 'orders:items-scenario',
    match: { method: 'GET', path: '/orders/:orderId/items' },
    response: { status: 200 },
  };

  // `body.equals` says "the body IS this JSON" (array order ignored), which an external API told apart by its content
  // requires and a scalar JSONPath cannot say.
  it('translates body.equals into JSON equality, array order ignored', async () => {
    const { client, posted } = fakeWiremock({});

    await WiremockDriver.of(client).stub({
      name: 'orders-by-warehouse',
      match: { method: 'POST', path: '/public/orders', body: { equals: { warehouseIds: ['w1'] } } },
      response: { status: 200 },
    });

    const request = (posted[0]!.body as { request: { bodyPatterns: unknown } }).request;
    expect(request.bodyPatterns).toEqual([{ equalToJson: { warehouseIds: ['w1'] }, ignoreArrayOrder: true }]);
  });

  it('answers no body when the mock is given none, and JSON when it is', async () => {
    const { client, posted } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    await driver.stub({ name: 'catalog-down', match: { method: 'GET', path: '/products/:sku' }, response: { status: 503 } });
    await driver.stub({ name: 'catalog-product', match: { method: 'GET', path: '/products/:sku' }, response: { status: 200, body: { sku: 'mug' } } });

    expect((posted[0]!.body as { response: unknown }).response).toEqual({ status: 503 });
    expect((posted[1]!.body as { response: unknown }).response).toEqual({ status: 200, headers: { 'Content-Type': 'application/json' }, jsonBody: { sku: 'mug' } });
  });

  it('answers a file by its bytes in base64, under its type', async () => {
    const { client, posted } = fakeWiremock({});

    await WiremockDriver.of(client).stub({
      name: 'thumbnail',
      match: { method: 'GET', path: '/thumbnails/:id' },
      response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff]) } },
    });

    expect((posted[0]!.body as { response: unknown }).response).toEqual({ status: 200, headers: { 'Content-Type': 'image/jpeg' }, base64Body: '/9j/' });
  });

  it('records a call its file answered with the file, never its bytes', async () => {
    const client: WiremockAdminClient = {
      postJson: async <T>() => ({ id: 'm-1' }) as T,
      putJson: async <T>() => undefined as T,
      deleteJson: async <T>() => undefined as T,
      getJson: async <T>() =>
        ({
          requests: [
            {
              request: { url: '/thumbnails/7', method: 'GET' },
              response: { status: 200, body: '\ufffd\ufffd', bodyAsBase64: '/9j/', headers: { 'Content-Type': 'image/jpeg' } },
              stubMapping: { id: 'm-1', name: 'thumbnail' },
            },
          ],
        }) as T,
      putText: async () => undefined,
    };
    const driver = WiremockDriver.of(client);
    await driver.stub({
      name: 'thumbnail',
      match: { method: 'GET', path: '/thumbnails/:id' },
      response: { status: 200, file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff]) } },
    });

    expect(await driver.everything()).toEqual([
      {
        url: '/thumbnails/7',
        method: 'GET',
        bodyText: '',
        headers: {},
        servedBy: { id: 'm-1', name: 'thumbnail' },
        responseStatus: 200,
        responseFile: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 3 },
      },
    ]);
  });

  // Setting twice would stack two competing mappings of the same priority on the same pattern, and let insertion
  // order decide.
  it('replaces its own instead of stacking a second one', async () => {
    const { client, posted, deleted } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    await driver.stub(stub);
    await driver.stub(stub);

    expect(deleted).toEqual(['/__admin/mappings/posé-1']);
    expect(posted[1]?.body).toMatchObject({ id: 'posé-1' });
  });

  // The project may reset its mappings without telling us: the remembered id then points to nothing.
  it('sets the stub again when the remembered id no longer holds', async () => {
    const { client, posted, absent } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    await driver.stub(stub);
    absent.add('/__admin/mappings/posé-1');
    await driver.stub(stub);

    expect(posted).toHaveLength(2);
  });

  it('forgets what it set when the project reloads its stubs', async () => {
    const { client, posted, updated } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    await driver.stub(stub);
    driver.forget();
    await driver.stub(stub);

    expect(posted).toHaveLength(2);
    expect(updated).toHaveLength(0);
  });

  // Between scenarios the library removes its stubs from the server by id, then starts with a fresh post, never an
  // update of a mapping that no longer exists.
  it('deletes the stubs it set from the server, then starts afresh', async () => {
    const { client, posted, updated, deleted } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    await driver.stub(stub);
    await driver.resetPlaced();
    await driver.stub(stub);

    expect(deleted).toEqual(['/__admin/mappings/posé-1']);
    expect(posted).toHaveLength(2);
    expect(updated).toHaveLength(0);
  });

  // The project may have reset Wiremock itself: the cleanup reached its goal and must not fail the next scenario over
  // an admin detail.
  it('tolerates a stub already gone at cleanup', async () => {
    const { client, absent } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    await driver.stub(stub);
    absent.add('/__admin/mappings/posé-1');

    await expect(driver.resetPlaced()).resolves.toBeUndefined();
  });
});

describe('the calls a scenario leaves in the journal', () => {
  const journalReads = (asked: readonly string[]): number => asked.filter((path) => path === '/__admin/requests').length;

  it('are emptied from the server', async () => {
    const { client, deleted } = fakeWiremock({});

    await WiremockDriver.of(client).forgetCalls();

    expect(deleted).toEqual(['/__admin/requests']);
  });

  it('are read afresh once forgotten, never from an answer fetched before', async () => {
    const { client, asked } = fakeWiremock({});
    const driver = WiremockDriver.of(client);

    const before = driver.everything();
    await driver.forgetCalls();
    await Promise.all([before, driver.everything()]);

    expect(journalReads(asked)).toBe(2);
  });

  it('leave the read that replaced them shared until its own release', async () => {
    const { client, asked } = fakeWiremock({});
    const driver = WiremockDriver.of(client);
    await driver.everything();
    await driver.forgetCalls();

    const replacing = driver.everything();
    // Queued after the release of the read fetched before, and before the release of the one that replaced it.
    const sharedMeanwhile = await new Promise<boolean>((resolve) => setTimeout(() => resolve(driver.everything() === replacing), 0));

    expect(sharedMeanwhile).toBe(true);
    expect(journalReads(asked)).toBe(2);
  });
});

describe('the static baseline', () => {
  // Without a configured reader the library touches nothing: a corpus loading its mappings otherwise stays in control.
  it('does nothing when no baseline is configured', async () => {
    const { client, deleted, posted } = fakeWiremock({});

    await WiremockDriver.of(client).loadBaseline();

    expect(deleted).toEqual([]);
    expect(posted).toEqual([]);
  });

  // Body files go BEFORE the mappings: a mapping references its body by bodyFileName, which must already be there.
  it('wipes everything, then uploads the files, then the mappings', async () => {
    const { client, deleted, posted, putFiles } = fakeWiremock({});
    const baseline = () => ({
      mappings: [{ name: 'get-order', request: {}, response: { bodyFileName: 'get-order.json' } }],
      files: [{ name: 'get-order.json', content: '{"id":1}' }],
    });

    await WiremockDriver.of(client, baseline).loadBaseline();

    expect(deleted).toEqual(['/__admin/mappings']);
    expect(putFiles).toEqual([{ path: '/__admin/files/get-order.json', body: '{"id":1}' }]);
    expect(posted.map((p) => p.path)).toEqual(['/__admin/mappings']);
    expect((posted[0]!.body as { name: string }).name).toBe('get-order');
  });
});

describe('what run --observe reads of WireMock', () => {
  function adminAnswering(answers: Record<string, unknown>): WiremockAdminClient {
    return {
      postJson: async <T>() => undefined as T,
      putJson: async <T>() => undefined as T,
      deleteJson: async <T>() => undefined as T,
      getJson: async <T>(path: string) => answers[path] as T,
      putText: async () => undefined,
    };
  }

  it('tells the host a call was sent to, and the mapping that served it', async () => {
    const client = adminAnswering({
      '/__admin/requests': {
        requests: [
          {
            request: { url: '/v1/customers/me', method: 'GET', headers: { Host: 'customers-api:8080', Accept: 'application/json' } },
            response: { status: 200, body: '{"roles":["customer"]}' },
            stubMapping: { id: 'm-1', name: 'profile-of-alice' },
            wasMatched: true,
          },
          { request: { url: '/v1/unknown', method: 'GET', headers: { Host: 'wiremock:8080' } }, response: { status: 404 }, wasMatched: false },
        ],
      },
    });

    const calls = await WiremockDriver.of(client).everything();

    expect(calls).toEqual([
      { url: '/v1/unknown', method: 'GET', bodyText: '', headers: { host: 'wiremock:8080' }, host: 'wiremock:8080', matched: false, responseStatus: 404 },
      {
        url: '/v1/customers/me',
        method: 'GET',
        bodyText: '',
        headers: { host: 'customers-api:8080', accept: 'application/json' },
        host: 'customers-api:8080',
        matched: true,
        servedBy: { id: 'm-1', name: 'profile-of-alice' },
        responseStatus: 200,
        responseBody: { roles: ['customer'] },
        responseBodyText: '{"roles":["customer"]}',
      },
    ]);
  });

  it('lists the mappings it holds, as WireMock writes them', async () => {
    const mapping = { id: 'm-1', name: 'profile-of-alice', request: { method: 'GET', urlPath: '/v1/customers/me' }, response: { status: 200, jsonBody: { roles: ['customer'] } } };
    const client = adminAnswering({ '/__admin/mappings': { mappings: [mapping] } });

    expect(await WiremockDriver.of(client).mappings()).toEqual([mapping]);
  });
});
