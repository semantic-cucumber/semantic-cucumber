import { afterAll, describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import { forgetCaches } from '../../src/http/caches';
import { STUB_CASES } from './stub-match.cases';

// A running WireMock (`docker run -p 18089:8080 wiremock/wiremock`), named by WIREMOCK_URL.
const wiremock = process.env['WIREMOCK_URL'];

// The table the browser's interception is checked against is WireMock's behaviour.
describe.skipIf(wiremock === undefined)('a stub of the library, served by a real WireMock', () => {
  // The driver takes away what it placed: no global delete, which would wipe a test file played beside this one.
  afterAll(() => forgetCaches());

  for (const { why, match, where, call, served } of STUB_CASES) {
    it(`${served ? 'serves' : 'leaves'} a call with ${why}`, async () => {
      forgetCaches();
      await Drivers.wiremock(wiremock!).stub({ name: 'stub', match, ...(where !== undefined ? { where } : {}), response: { status: 200 } });

      const answer = await fetch(`${wiremock}${call.path}`, {
        method: call.method,
        headers: { 'Content-Type': 'application/json', ...call.headers },
        ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
      });

      expect(answer.status === 200).toBe(served);
    });
  }
});
