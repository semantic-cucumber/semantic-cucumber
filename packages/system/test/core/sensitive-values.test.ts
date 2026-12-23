import { afterEach, describe, expect, it } from 'vitest';
import { REDACTED, declareSecretNames, isMaskedField, isSensitiveName, secretNameProblems, withoutSecrets } from '../../src/core/sensitive-values';

const aToken = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJjLTEifQ.c2lnbmF0dXJl';

describe('the names whose value a run never publishes', () => {
  it.each(['password', 'newPassword', 'password_hash', 'passwd', 'pwd', 'passphrase', 'motDePasse', 'mdp', 'pin', 'otp', 'clientSecret', 'X-Api-Key', 'api_key', 'accessKey', 'Ocp-Apim-Subscription-Key', 'credentials', 'private-key', 'auth', 'token', 'accessToken', 'refresh_token', 'Authorization', 'proxy-authorization', 'http.request.header.authorization', 'Cookie', 'Set-Cookie', 'http.response.header.set-cookie', 'JSESSIONID', 'connect.sid', '_csrf', 'code_verifier'])(
    'include %s',
    (name) => expect(isSensitiveName(name)).toBe(true),
  );

  // Met in real suites: a business session, a rate limiter's counter, a CORS header.
  it.each(['email', 'name', 'tokenType', 'tokens', 'max_tokens', 'status', 'orderId', 'accept', 'value', 'key', 'session', 'sessionId', 'id_session', 'access-control-allow-credentials', 'cookieConsent', 'author', 'pinned', 'authorization_endpoint', 'code', 'postalCode', 'signature', 'signatureType'])('leave %s shown', (name) =>
    expect(isSensitiveName(name)).toBe(false),
  );
});

describe('the field of an object', () => {
  it('is masked under a sensitive name', () => {
    expect(isMaskedField({ password: 'x' }, 'password', 'x')).toBe(true);
    expect(isMaskedField({ email: 'a' }, 'email', 'a')).toBe(false);
  });

  it('is masked as the value of a pair named after a secret, as a cookie read in the browser', () => {
    expect(isMaskedField({ name: 'session', value: 'v' }, 'value', 'v')).toBe(true);
    expect(isMaskedField({ name: 'sid', value: 'v' }, 'value', 'v')).toBe(true);
    expect(isMaskedField({ name: 'x-api-key', value: 'v' }, 'value', 'v')).toBe(true);
    expect(isMaskedField({ name: 'theme', value: 'dark' }, 'value', 'dark')).toBe(false);
    expect(isMaskedField({ name: 'session', value: 'v' }, 'name', 'session')).toBe(false);
  });

  it('is masked as a session cookie among the cookies, and kept as a session elsewhere', () => {
    expect(withoutSecrets({ cookies: { session: 'opaque', theme: 'dark' }, session: 'S-42' })).toEqual({ cookies: { session: REDACTED, theme: 'dark' }, session: 'S-42' });
  });

  it('is kept as the value of a message or of a cache entry, whose key is no name', () => {
    expect(isMaskedField({ key: 'reset-token', value: { type: 'ResetRequested' } }, 'value', { type: 'ResetRequested' })).toBe(false);
  });

  it('keeps a value that is absent, empty or a flag, which tell nothing of the secret', () => {
    expect(isMaskedField({}, 'password', '')).toBe(false);
    expect(isMaskedField({}, 'password', null)).toBe(false);
    expect(isMaskedField({}, 'password', undefined)).toBe(false);
    expect(isMaskedField({}, 'passwordSet', true)).toBe(false);
  });
});

describe('a value as a run publishes it', () => {
  it('masks a field under a sensitive name whatever its depth and its type, and keeps the others', () => {
    expect(withoutSecrets({ email: 'alice@demo-shop.test', password: 'correct horse', account: { password_hash: 'h', name: 'Alice', vault: { secret: 1234 } }, credentials: { user: 'alice' } })).toEqual({
      email: 'alice@demo-shop.test',
      password: REDACTED,
      account: { password_hash: REDACTED, name: 'Alice', vault: { secret: REDACTED } },
      credentials: REDACTED,
    });
  });

  it('masks the value of the pairs named after a secret', () => {
    expect(withoutSecrets([{ name: 'session', value: 'opaque' }, { name: 'theme', value: 'dark' }])).toEqual([
      { name: 'session', value: REDACTED },
      { name: 'theme', value: 'dark' },
    ]);
  });

  it('descends into a body serialised as JSON, and keeps it as written when it holds no secret', () => {
    expect(withoutSecrets({ bodyText: '{"email":"a","password":"correct horse"}' })).toEqual({ bodyText: `{"email":"a","password":"${REDACTED}"}` });
    expect(withoutSecrets({ bodyText: '{ "amount": 1.0, "id": 9007199254740993 }' })).toEqual({ bodyText: '{ "amount": 1.0, "id": 9007199254740993 }' });
  });

  it('keeps the masking an object serialises itself with', () => {
    const headers = Object.defineProperty({ 'x-trace': 'in memory' }, 'toJSON', { enumerable: false, value: () => ({ 'x-trace': 'as written' }) });

    expect(withoutSecrets({ headers })).toEqual({ headers: { 'x-trace': 'as written' } });
  });

  it('keeps a date as a date, which a message writes in its own way', () => {
    const at = new Date('2026-11-26T00:00:00Z');

    expect(withoutSecrets({ at }).at).toBe(at);
  });

  it('is the same once published again', () => {
    const once = withoutSecrets({ authorization: `Bearer ${aToken}`, note: `Bearer ${aToken}`, body: 'password=x&a=b' });

    expect(withoutSecrets(once)).toEqual(once);
  });
});

describe('a text', () => {
  it('loses the JSON web tokens it carries, wherever they stand', () => {
    expect(withoutSecrets(aToken)).toBe(REDACTED);
    expect(withoutSecrets(`/reset?code=${aToken}&next=/`)).toBe(`/reset?code=${REDACTED}&next=/`);
  });

  it('loses a bearer credential, which a field of any name may carry', () => {
    expect(withoutSecrets('Bearer service-credential-0001')).toBe(`Bearer ${REDACTED}`);
    expect(withoutSecrets('sent with Bearer service-credential-0001, then retried')).toBe(`sent with Bearer ${REDACTED}, then retried`);
  });

  it('loses the sensitive values of the query of an address', () => {
    expect(withoutSecrets('/reset-password?token=abc123&next=/account')).toBe(`/reset-password?token=${REDACTED}&next=/account`);
  });

  it('keeps a statement as written, whose `=` binds no value', () => {
    expect(withoutSecrets('UPDATE customers SET password_hash=? WHERE id=?')).toBe('UPDATE customers SET password_hash=? WHERE id=?');
  });

  it('is searched for tokens in a time that follows its length', () => {
    // Compared with one another and in processor time: a duration would tell how busy the machine is.
    const costOf = (text: string): number => {
      const before = process.cpuUsage();
      withoutSecrets(text);
      const { user, system } = process.cpuUsage(before);
      return user + system;
    };
    const short = costOf(`${'eyJ'.repeat(25_000)}.eyJ`);
    const fourTimesLonger = costOf(`${'eyJ'.repeat(100_000)}.eyJ`);

    // Four times the cost when it follows the length, sixteen when it follows its square.
    expect(fourTimesLonger / short).toBeLessThan(8);
    expect(costOf('eyJ'.repeat(400_000))).toBeLessThan(fourTimesLonger);
  });

  it('loses the sensitive values of a body sent as a form, the others kept', () => {
    expect(withoutSecrets('grant_type=password&username=alice&password=correct%20horse&client_secret=s3')).toBe(
      `grant_type=password&username=alice&password=${REDACTED}&client_secret=${REDACTED}`,
    );
    expect(withoutSecrets('page=2&sort=price')).toBe('page=2&sort=price');
  });

  it('loses the user and the password an address carries before its host, and keeps its scheme and its host', () => {
    expect(withoutSecrets('mysql://shop:s3cret-pass@db:3306/orders')).toBe(`mysql://${REDACTED}@db:3306/orders`);
    expect(withoutSecrets('called https://alice:pa55@payments.test/charge then retried')).toBe(`called https://${REDACTED}@payments.test/charge then retried`);
    expect(withoutSecrets('ssh://git@forge.test/shop.git')).toBe('ssh://git@forge.test/shop.git');
  });

  it('loses a basic credential, which a field of any name may carry', () => {
    const credential = btoa('alice:correct horse');

    expect(withoutSecrets(`Basic ${credential}`)).toBe(`Basic ${REDACTED}`);
    expect(withoutSecrets(`retried with Basic ${credential}, refused`)).toBe(`retried with Basic ${REDACTED}, refused`);
  });

  it('keeps a word after Basic, which encodes no user and password', () => {
    expect(withoutSecrets('Refuses a call without Basic authentication')).toBe('Refuses a call without Basic authentication');
    expect(withoutSecrets('Basic Auth credentials')).toBe('Basic Auth credentials');
  });

  it('loses the signature and the code of an address or a form, which are business words elsewhere', () => {
    expect(withoutSecrets('/assets/cart.png?X-Amz-Credential=AKIA1&X-Amz-Signature=9f8e&w=200')).toBe(`/assets/cart.png?X-Amz-Credential=${REDACTED}&X-Amz-Signature=${REDACTED}&w=200`);
    expect(withoutSecrets('/download?sv=2024&sig=Zx9%2B&se=2027')).toBe(`/download?sv=2024&sig=${REDACTED}&se=2027`);
    expect(withoutSecrets('/callback?code=a1b2c3&state=xyz')).toBe(`/callback?code=${REDACTED}&state=xyz`);
    expect(withoutSecrets('grant_type=authorization_code&code=a1b2c3&code_verifier=v3r1f13r')).toBe(`grant_type=authorization_code&code=${REDACTED}&code_verifier=${REDACTED}`);
    expect(withoutSecrets({ code: 'SUMMER10', signature: 'Alice Martin', postalCode: '75011' })).toEqual({ code: 'SUMMER10', signature: 'Alice Martin', postalCode: '75011' });
  });

  it('loses the quoted value written after a sensitive name, as a diff or a cut body shows it', () => {
    expect(withoutSecrets(`expected { email: 'a@demo-shop.test', password: 'correct horse' } to deeply equal {}`)).toBe(
      `expected { email: 'a@demo-shop.test', password: '${REDACTED}' } to deeply equal {}`,
    );
    expect(withoutSecrets('-   "password": "correct horse",\n+   "password": "wrong horse",')).toBe(`-   "password": "${REDACTED}",\n+   "password": "${REDACTED}",`);
    expect(withoutSecrets('{"email":"a@demo-shop.test","accessToken":"opaque-1","items":[{"sku":"MUG-01","qu')).toBe(`{"email":"a@demo-shop.test","accessToken":"${REDACTED}","items":[{"sku":"MUG-01","qu`);
  });

  it('loses the literal a statement assigns to a sensitive column, and keeps the others and an emptied one', () => {
    expect(withoutSecrets("UPDATE customers SET password_hash = 'scrypt$salt$hash', status = 'ACTIVE' WHERE id = 42")).toBe(
      `UPDATE customers SET password_hash = '${REDACTED}', status = 'ACTIVE' WHERE id = 42`,
    );
    expect(withoutSecrets("UPDATE customers SET password_hash = '', status = 'DELETED' WHERE id = ?")).toBe("UPDATE customers SET password_hash = '', status = 'DELETED' WHERE id = ?");
  });

  it('is kept as written when it carries none', () => {
    expect(withoutSecrets('The bearer of this order is Alice')).toBe('The bearer of this order is Alice');
    expect(withoutSecrets('Refuses a call without Bearer authentication')).toBe('Refuses a call without Bearer authentication');
    expect(withoutSecrets('a=b is an equation')).toBe('a=b is an equation');
  });
});

describe('the names a project declares', () => {
  afterEach(() => declareSecretNames({}));

  it('mask a value under a name the rule does not know, whatever its case and its dashes', () => {
    declareSecretNames({ mask: ['exchange-code'] });

    expect(withoutSecrets({ exchangeCode: 'c-1', Exchange_Code: 'c-2', code: 'c-3' })).toEqual({ exchangeCode: REDACTED, Exchange_Code: REDACTED, code: 'c-3' });
    expect(withoutSecrets('/callback?exchangeCode=c-1&next=/')).toBe(`/callback?exchangeCode=${REDACTED}&next=/`);
  });

  it('show a value the rule masks for its name alone', () => {
    declareSecretNames({ show: ['searchToken'] });

    expect(withoutSecrets({ searchToken: 'page-2', accessToken: 'opaque' })).toEqual({ searchToken: 'page-2', accessToken: REDACTED });
    expect(withoutSecrets('/products?search_token=page-2')).toBe('/products?search_token=page-2');
  });

  it('never show a value shaped as a token or a bearer credential, under a shown name included', () => {
    declareSecretNames({ show: ['searchToken'] });

    expect(withoutSecrets({ searchToken: aToken, note: 'Bearer service-credential-0001' })).toEqual({ searchToken: REDACTED, note: `Bearer ${REDACTED}` });
  });

  it('show the code of an address the project names', () => {
    declareSecretNames({ show: ['code'] });

    expect(withoutSecrets('/callback?code=a1b2c3&sig=Zx9')).toBe(`/callback?code=a1b2c3&sig=${REDACTED}`);
  });

  it('show the cookie of a session the project names', () => {
    declareSecretNames({ show: ['sid'] });

    expect(withoutSecrets([{ name: 'sid', value: 'v' }, { name: 'session', value: 'v' }])).toEqual([{ name: 'sid', value: 'v' }, { name: 'session', value: REDACTED }]);
  });

  it('are forgotten when a project declares none', () => {
    declareSecretNames({ mask: ['exchangeCode'], show: ['searchToken'] });
    declareSecretNames({});

    expect([isSensitiveName('exchangeCode'), isSensitiveName('searchToken')]).toEqual([false, true]);
  });
});

describe('the names of a project that cannot be used', () => {
  it('are none when the project declares nothing, one list or two lists apart', () => {
    expect([secretNameProblems(undefined), secretNameProblems({}), secretNameProblems({ mask: ['exchangeCode'] }), secretNameProblems({ mask: ['exchangeCode'], show: ['searchToken'] })]).toEqual([[], [], [], []]);
  });

  it('name the list that is not one of names', () => {
    expect(secretNameProblems({ mask: 'exchangeCode', show: ['searchToken', 3] })).toEqual([
      { kind: 'notNames', list: 'mask' },
      { kind: 'notNames', list: 'show' },
    ]);
  });

  it('name a declaration that is not two lists, and a key the rule does not read', () => {
    expect([secretNameProblems('exchangeCode'), secretNameProblems(['exchangeCode']), secretNameProblems(null)]).toEqual([[{ kind: 'notLists' }], [{ kind: 'notLists' }], [{ kind: 'notLists' }]]);
    expect(secretNameProblems({ masks: ['exchangeCode'], show: [] })).toEqual([{ kind: 'unreadKey', key: 'masks' }]);
  });

  it('name what is both masked and shown, whatever its case and its dashes', () => {
    expect(secretNameProblems({ mask: ['search-token'], show: ['searchToken'] })).toEqual([{ kind: 'inBothLists', name: 'search-token' }]);
  });
});
