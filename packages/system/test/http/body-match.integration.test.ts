import { afterAll, describe, expect, it } from 'vitest';
import { bodyMatches, matchesJsonPath } from '../../src/http/body-match';
import { MATCHES_CASES } from './body-match.cases';
import { oneOf } from './one-of.fixture';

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
    request: { method: 'POST', url: '/matches', bodyPatterns: [{ matchesJsonPath: matchesJsonPath(motif) }] },
    response: { status: 200 },
  });
  return (await call('/matches', 'POST', body)) === 200;
}

// The stub served a body its own assertion refused — two rules for one word.
describe.skipIf(wiremock === undefined)('matches, the stub WireMock serves and the check of the library', () => {
  afterAll(() => call(`/__admin/mappings/${MAPPING_ID}`, 'DELETE'));

  for (const { body, carries, why } of MATCHES_CASES) {
    it(`agree on a body with ${why}`, async () => {
      expect(await served({ a: 1, b: 2 }, body)).toBe(carries);
      expect(bodyMatches(body, { a: 1, b: 2 })).toBe(carries);
    });
  }

  it('agree on null and on a key JSONPath would not read bare', async () => {
    expect(await served({ expectedBack: null }, { expectedBack: null })).toBe(true);
    expect(await served({ 'template-id': 7 }, { 'template-id': 7 })).toBe(true);
  });

  it.each([
    [{ sku: /MUG/ }, { sku: 'A-MUG-01' }, true],
    [{ sku: /^MUG-\d+$/ }, { sku: 'MUG-01' }, true],
    [{ sku: /^MUG-\d+$/ }, { sku: 'X MUG-01' }, false],
    [{ sku: /mug/i }, { sku: 'MUG-01' }, true],
    [{ label: /é/i }, { label: 'É' }, true],
    [{ price: /12\s€/ }, { price: '12 €' }, true],
    [{ sku: /MUG/ }, { sku: 'line\nMUG' }, true],
    [{ quantity: /4/ }, { quantity: 42 }, true],
    [{ gift: /tru/ }, { gift: true }, true],
    [{ note: /nul/ }, { note: null }, false],
    [{ note: /^$/ }, { note: null }, true],
    [{ note: /^$/ }, { other: 1 }, true],
    [{ lines: /a/ }, { lines: { sku: 'a' } }, false],
    [{ path: /a\/b/ }, { path: 'a/b' }, true],
    [{ path: /[/]/ }, { path: 'a/b' }, true],
    [{ ids: /1/ }, { ids: [1] }, true],
    [{ skus: ['mug', 'lamp'] }, { skus: ['lamp', 'mug'] }, true],
    [{ skus: ['mug', 'lamp'] }, { skus: ['mug', 'lamp', 'tee'] }, false],
    [{ skus: ['mug', 'lamp'] }, { skus: ['mug', 'mug'] }, false],
    [{ ids: [1, 2] }, { ids: ['1', '2'] }, true],
    [{ flags: [true] }, { flags: ['true'] }, false],
    [{ letters: ['a', 'b'] }, { letters: 'ba' }, true],
    [{ skus: [] }, { skus: [] }, true],
    [{ skus: [] }, { skus: null }, false],
    [{ skus: [] }, { other: 1 }, false],
    [{ status: oneOf('PAID', 'SHIPPED') }, { status: 'SHIPPED' }, true],
    [{ status: oneOf('PAID', 'SHIPPED') }, { status: 'NEW' }, false],
    [{ noticeId: oneOf(4101, 4102) }, { noticeId: '4102' }, true],
    [{ ids: [1] }, { ids: ['01'] }, true],
    [{ ids: [1] }, { ids: ['1.0'] }, true],
    [{ ids: [1] }, { ids: [' 1'] }, false],
    [{ quantity: '1.0' }, { quantity: 1 }, true],
    [{ quantity: 1 }, { quantity: '1.0' }, false],
    [{ quantity: oneOf('01', 7) }, { quantity: 1 }, true],
    [{ skus: [] }, { skus: '' }, true],
    [{ parts: ['a', 'ab', 'b'] }, { parts: 'aab' }, true],
    [{ price: /12\s€/ }, { price: '12\u00A0€' }, true],
    [{ price: /12\s€/ }, { price: '12\u202F€' }, true],
    [{ price: /12\S€/ }, { price: '12\u00A0€' }, false],
    [{ ref: /^[A-Z]{2,3}-\d{4}$/ }, { ref: 'AB-1234' }, true],
    [{ code: /\cA\x41\u0041/ }, { code: '\u0001AA' }, true],
    [{ word: /^[\w\s-]+$/ }, { word: 'mug - blue' }, true],
  ])('agree on %j against %j, %s for both', async (motif, body, carries) => {
    expect(await served(motif, body)).toBe(carries);
    expect(bodyMatches(body, motif)).toBe(carries);
  });
});

