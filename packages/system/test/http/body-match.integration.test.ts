import { afterAll, describe, expect, it } from 'vitest';
import { bodyContains, containsJsonPath } from '../../src/http/body-match';
import { CONTAINS_CASES } from './body-match.cases';

// A running WireMock (`docker run -p 18089:8080 wiremock/wiremock`), named by WIREMOCK_URL.
const wiremock = process.env['WIREMOCK_URL'];

async function call(path: string, method: string, body?: unknown): Promise<number> {
  const response = await fetch(`${wiremock}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return response.status;
}

// Its own mapping only: a global delete would wipe the one of a test file played beside this one.
const MAPPING_ID = '6f1e5b0c-0f55-4c1d-9a55-05501000c0de';

async function served(motif: Readonly<Record<string, unknown>>, body: unknown): Promise<boolean> {
  await call(`/__admin/mappings/${MAPPING_ID}`, 'DELETE');
  await call('/__admin/mappings', 'POST', {
    id: MAPPING_ID,
    request: { method: 'POST', url: '/contains', bodyPatterns: [{ matchesJsonPath: containsJsonPath(motif) }] },
    response: { status: 200 },
  });
  return (await call('/contains', 'POST', body)) === 200;
}

// The stub served a body its own assertion refused — two rules for one word.
describe.skipIf(wiremock === undefined)('contains, the stub WireMock serves and the check of the library', () => {
  afterAll(() => call(`/__admin/mappings/${MAPPING_ID}`, 'DELETE'));

  for (const { body, carries, why } of CONTAINS_CASES) {
    it(`agree on a body with ${why}`, async () => {
      expect(await served({ a: 1, b: 2 }, body)).toBe(carries);
      expect(bodyContains(body, { a: 1, b: 2 })).toBe(carries);
    });
  }

  it('agree on an array value read as one of its values, and on null', async () => {
    expect(await served({ noticeId: [4101, 4102] }, { noticeId: 4102 })).toBe(true);
    expect(await served({ noticeId: [4101, 4102] }, { noticeId: 1 })).toBe(false);
    expect(await served({ expectedBack: null }, { expectedBack: null })).toBe(true);
    expect(await served({ 'template-id': 7 }, { 'template-id': 7 })).toBe(true);
  });
});
