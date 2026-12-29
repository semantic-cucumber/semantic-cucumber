import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { servedApartAt, serverPagesScriptAddress, withServedApartVerified } from '../../../../src/report/shell/served/served-apart';

describe('the scripts a served page loads apart', () => {
  it('carry the digest of what the server answers: a browser runs no other it may have kept', () => {
    const address = serverPagesScriptAddress();
    const digest = createHash('sha256').update(servedApartAt(address)!.body).digest('base64');

    expect(withServedApartVerified(`<script src="${address}"></script>`)).toBe(`<script src="${address}" integrity="sha256-${digest}"></script>`);
  });

  it('leave a script the server does not serve as it is', () => {
    expect(withServedApartVerified('<script src="/other.js"></script>')).toBe('<script src="/other.js"></script>');
  });
});
