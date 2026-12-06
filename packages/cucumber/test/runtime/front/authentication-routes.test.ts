import { describe, expect, it } from 'vitest';
import { seemsToAuthenticate } from '../../../src/runtime/front/authentication-routes';

describe('the routes a call seems to authenticate on', () => {
  it('recognizes the standard routes of OpenID Connect and OAuth', () => {
    expect(
      [
        '/.well-known/openid-configuration',
        '/auth/realms/shop/.well-known/openid-configuration',
        '/.well-known/oauth-authorization-server',
        '/realms/shop/protocol/openid-connect/certs',
        '/oauth2/authorize',
        '/oauth/token',
        '/token',
        '/.well-known/jwks.json',
        '/userinfo',
      ].map(seemsToAuthenticate),
    ).toEqual([true, true, true, true, true, true, true, true, true]);
  });

  it('leaves the routes of the business alone, a word that only contains one of them included', () => {
    expect(['/orders', '/v1/cart', '/tokens-of-gratitude', '/flags/proxy', '/v1/orders/recent'].map(seemsToAuthenticate)).toEqual([false, false, false, false, false]);
  });
});
