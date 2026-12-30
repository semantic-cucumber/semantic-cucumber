import { afterEach, describe, expect, it } from 'vitest';
import { EXPECTED_RULE } from '../../src/core/expected-rule';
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

  it('is masked as the value of an entry of the browser storage, read as { key, value }', () => {
    expect(withoutSecrets([{ key: 'access_token', value: 'opaque' }, { key: 'sid', value: 'opaque' }, { key: 'pref.theme', value: 'dark' }])).toEqual([
      { key: 'access_token', value: REDACTED },
      { key: 'sid', value: REDACTED },
      { key: 'pref.theme', value: 'dark' },
    ]);
  });

  // The rule promises a sensitive name is masked wherever it stands: a branch for one shape must not lose it in another.
  it.each(['password', 'accessToken', 'clientSecret', 'X-Api-Key', 'JSESSIONID', 'PHPSESSID', 'ASP.NET_SessionId', 'laravel_session', '_csrf', 'pin'])('is masked under %s in every shape an object gives it', (name) => {
    const shapes = (value: string) => [
      { [name]: value },
      { order: { [name]: value } },
      { orders: [{ [name]: value }] },
      { headers: { [name]: value } },
      { storage: { [name]: value } },
      { cookies: { [name]: value } },
      { session: { cookies: { [name]: value } } },
      { cookies: { name, value } },
      { cookies: { first: { name, value } } },
      { cookies: [{ name, value }] },
      [{ name, value }],
      [{ key: name, value }],
    ];

    expect(withoutSecrets(shapes('opaque-value'))).toEqual(shapes(REDACTED));
  });

  it('is masked among the cookies whatever the type of its value, an empty one kept', () => {
    expect(withoutSecrets({ cookies: { pin: 1234, accessToken: ['opaque'], refreshToken: '', theme: 'dark' } })).toEqual({
      cookies: { pin: REDACTED, accessToken: REDACTED, refreshToken: '', theme: 'dark' },
    });
  });

  it('is masked among the cookies with all that a whole cookie says of it', () => {
    expect(withoutSecrets({ cookies: { session: { value: 'opaque', path: '/' }, accessToken: { value: 'opaque' }, theme: { value: 'dark' } } })).toEqual({
      cookies: { session: REDACTED, accessToken: REDACTED, theme: { value: 'dark' } },
    });
  });

  it('is masked among the cookies an object gives by its own serialization', () => {
    expect(withoutSecrets({ cookies: { toJSON: () => ({ accessToken: 'opaque', session: 'opaque' }) } })).toEqual({ cookies: { accessToken: REDACTED, session: REDACTED } });
  });

  it('is masked as a session cookie under the prefix a browser protects', () => {
    expect(withoutSecrets({ cookies: { '__Host-session': 'opaque', '__Secure-PHPSESSID': 'opaque' } })).toEqual({ cookies: { '__Host-session': REDACTED, '__Secure-PHPSESSID': REDACTED } });
  });

  it('is kept among the cookies as a rule a Then expects, which carries no value', () => {
    const rule = { [EXPECTED_RULE]: { written: 'ValueIs.present()', nature: 'a constraint of a Then', mockLimit: 'never by a constraint of ValueIs', verifiedInThen: 'it', carriesWrittenValues: false } };

    expect(withoutSecrets({ cookies: { accessToken: rule } })).toEqual({ cookies: { accessToken: rule } });
    expect(withoutSecrets({ cookies: rule })).toEqual({ cookies: rule });
  });

  it('is kept under a business name that ends as a session does', () => {
    expect(withoutSecrets([{ name: 'yogaSession', value: 'Tuesday' }])).toEqual([{ name: 'yogaSession', value: 'Tuesday' }]);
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
  it('keeps a rule a Then expects as it is, wherever it stands, even under a sensitive name, when it carries no value the author wrote', () => {
    const rule = { [EXPECTED_RULE]: { written: 'ValueIs.present()', nature: 'a constraint of a Then', mockLimit: 'never by a constraint of ValueIs', verifiedInThen: 'it', carriesWrittenValues: false } };

    expect(withoutSecrets({ order: { reference: rule, password: rule } }).order).toEqual({ reference: rule, password: rule });
  });

  it('masks a rule that carries values the author wrote under a sensitive name, as it masks those values', () => {
    const rule = { [EXPECTED_RULE]: { written: 'ValueIs.oneOf("hunter2")', nature: 'a constraint of a Then', mockLimit: 'never by a constraint of ValueIs', verifiedInThen: 'it', carriesWrittenValues: true } };

    expect(withoutSecrets({ login: rule, password: rule })).toEqual({ login: rule, password: REDACTED });
  });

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

  it.each(['bearer', 'BEARER', 'Bearer'])('loses a credential whose scheme is written %s, and keeps the scheme as written', (scheme) => {
    expect(withoutSecrets(`${scheme} service-credential-0001`)).toBe(`${scheme} ${REDACTED}`);
  });

  it.each(['basic', 'BASIC'])('loses a credential whose scheme is written %s, but no word after it', (scheme) => {
    expect(withoutSecrets(`${scheme} ${btoa('alice:correct horse')}`)).toBe(`${scheme} ${REDACTED}`);
    expect(withoutSecrets(`${scheme} authentication`)).toBe(`${scheme} authentication`);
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

  it('decide of a cookie by its whole name, prefix included', () => {
    declareSecretNames({ mask: ['__Host-cart'], show: ['__Host-accessToken'] });
    const cookies = { '__Host-cart': 'v', '__Host-accessToken': 'v' };

    expect(withoutSecrets({ cookies })).toEqual({ cookies: { '__Host-cart': REDACTED, '__Host-accessToken': 'v' } });
    expect(withoutSecrets(Object.entries(cookies).map(([name, value]) => ({ name, value })))).toEqual([{ name: '__Host-cart', value: REDACTED }, { name: '__Host-accessToken', value: 'v' }]);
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

describe('the credentials of an address', () => {
  it.each([
    ['a token alone', 'https://ghp_x1@host/shop.git', `https://${REDACTED}@host/shop.git`],
    ['a password that holds an @', 'https://agent:p@ss@host/orders', `https://${REDACTED}@host/orders`],
    ['in a sentence', 'fetch of https://ghp_x1@host failed', `fetch of https://${REDACTED}@host failed`],
    ['of a broker', 'amqp://agent:pass@broker:5672', `amqp://${REDACTED}@broker:5672`],
    ['a password that holds an @, outside of the web', 'amqp://agent:p@ss@broker:5672', `amqp://${REDACTED}@broker:5672`],
    ['of a cache, without a user', 'redis://:s3cr3t@cache:6379', `redis://${REDACTED}@cache:6379`],
    ['of a channel', 'wss://ghp_x1@live.example/feed', `wss://${REDACTED}@live.example/feed`],
    ['a password that holds a quote', "amqp://agent:p'w\"x>y@broker:5672", `amqp://${REDACTED}@broker:5672`],
    ['a password that starts as a port', 'postgres://app:2024,Prod@db/orders', `postgres://${REDACTED}@db/orders`],
    ['a password that starts as a port, before a host and its port', 'amqp://app:2024;Prod@broker:5672', `amqp://${REDACTED}@broker:5672`],
    ['a token that holds a comma', 'https://to,ken@host/shop.git', `https://${REDACTED}@host/shop.git`],
    ['in a list of brokers', 'amqp://agent:pass@broker:5672;mailto:bob@x.example', `amqp://${REDACTED}@broker:5672;mailto:bob@x.example`],
    ['whatever the case of its scheme', 'HTTPS://ghp_x1@host/shop.git', `HTTPS://${REDACTED}@host/shop.git`],
  ])('are masked, %s', (_which, written, published) => {
    expect(withoutSecrets(written)).toBe(published);
  });

  it.each([['the user every host of repositories shares', 'ssh://git@host/shop.git'], ['an address of mail in a query', 'http://host/customers?mail=a@b.example'], ['an address of mail in a path', 'http://host/customers/a@b.example'], ['an address of mail in a query without a path', 'http://host?mail=a@b.example'], ['an address of mail beside an address with a port', 'https://shop.example:8443,bob@x.example'], ['an address of mail in a query after a port', 'http://localhost:4200?mail=a@b.example'], ['a rule after an address with a port, in a stylesheet', 'url(https://cdn.example:8443)}@media print{}'], ['a scope of packages', 'https://cdn.example/@shop/pay'], ['an address of mail beside an address, in a list', 'https://shop.example,alice@x.example'], ['an address of mail after an address, in a page', 'https://shop.example<br>help@shop.example'], ['a rule after an address, in a stylesheet', 'url(https://cdn.example)}@media print{}'], ['an address of mail after an address, between quotes', '"https://shop.example" "alice@x.example"']])('leaves shown %s', (_which, written) => {
    expect(withoutSecrets(written)).toBe(written);
  });
});

describe('a secret in an address a longer text holds', () => {
  it.each([
    ['a stylesheet', 'a{background:url("/a.png?token=t-1")}b{color:red}', `a{background:url("/a.png?token=${REDACTED}")}b{color:red}`],
    ['a page', '<a href="/pay?api_key=k-1&total=12">Pay</a>', `<a href="/pay?api_key=${REDACTED}&total=12">Pay</a>`],
    ['a stylesheet that quotes no address', 'a{background:url(/a.png?token=t-1)}b{color:red}', `a{background:url(/a.png?token=${REDACTED})}b{color:red}`],
    ['a list of images', '/a.png?token=t-1, /b.png 2x', `/a.png?token=${REDACTED}, /b.png 2x`],
  ])('is masked alone, the text of %s kept', (_where, written, published) => {
    expect(withoutSecrets(written)).toBe(published);
    expect(withoutSecrets(published)).toBe(published);
  });

  it.each([
    ["GET /login?password=p'a)bc", `GET /login?password=${REDACTED}`],
    ['GET /back?code=4/0Ab(cd)ef&state=1', `GET /back?code=${REDACTED}&state=1`],
    ['opened "/login?password=p\'a)bc" twice', `opened "/login?password=${REDACTED}" twice`],
    ["opened '/login?password=p'a)bc' twice", `opened '/login?password=${REDACTED}' twice`],
    ['{\\"href\\":\\"/pay?token=t-1\\",\\"total\\":12}', `{\\"href\\":\\"/pay?token=${REDACTED}\\",\\"total\\":12}`],
  ])('is masked whole when it holds a quote or a bracket, %s', (written, published) => {
    expect(withoutSecrets(written)).toBe(published);
  });

  it('is looked for in a text of any length', () => {
    expect(withoutSecrets(`/a?x=${'y'.repeat(12_000_000)}&token=t-1`).endsWith(`&token=${REDACTED}`)).toBe(true);
  });

  it('is masked whole in a form body, whatever characters its value holds', () => {
    expect(withoutSecrets(`email=a&password=p'a,b)c`)).toBe(`email=a&password=${REDACTED}`);
  });
});

describe('a secret written in XML or in a multipart body', () => {
  const part = (name: string, value: string, extraHeader = '') => `--b\r\nContent-Disposition: form-data; name="${name}"\r\n${extraHeader}\r\n${value}\r\n`;

  it('is masked as the content of an element named after it, its attributes and prefix kept', () => {
    expect(withoutSecrets('<login><user>ada</user><password>hunter2</password></login>')).toBe(
      '<login><user>ada</user><password><redacted></password></login>',
    );
    expect(withoutSecrets('<wsse:Password Type="text">hunter2</wsse:Password>')).toBe('<wsse:Password Type="text"><redacted></wsse:Password>');
    expect(withoutSecrets('<apiKey><![CDATA[hu<nter2]]></apiKey>')).toBe('<apiKey><redacted></apiKey>');
    expect(withoutSecrets('<password>\n  <![CDATA[hunter2]]>\n</password>')).toBe('<password><redacted></password>');
    expect(withoutSecrets('<ns.a:password>hunter2</ns.a:password>')).toBe('<ns.a:password><redacted></ns.a:password>');
  });

  it('is masked as the value of a part named after it, the other parts kept', () => {
    const sent = `${part('user', 'ada')}${part('password', 'hunter2')}${part('token', 'first\r\nsecond', 'Content-Type: text/plain\r\n')}--b--`;

    expect(withoutSecrets(sent)).toBe(
      `${part('user', 'ada')}${part('password', '<redacted>')}${part('token', '<redacted>', 'Content-Type: text/plain\r\n')}--b--`,
    );
  });

  it('is masked in a part the body was cut in', () => {
    expect(withoutSecrets('Content-Disposition: form-data; name="password"\r\n\r\nhunter2')).not.toContain('hunter2');
  });

  it('leaves an empty element and an empty part as they are', () => {
    const sent = `<password></password>${part('password', '')}${part('user', 'ada')}--b--`;

    expect(withoutSecrets(sent)).toBe(sent);
  });
});
