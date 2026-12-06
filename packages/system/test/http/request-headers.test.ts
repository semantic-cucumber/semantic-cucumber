import { afterEach, describe, expect, it } from 'vitest';
import { declareSecretNames } from '../../src/core/sensitive-values';
import { recordedRequest } from '../../src/http/external-api.driver';

describe('the headers of a recorded request', () => {
  it('are read under lowercase names, whatever case the client wrote them in', () => {
    const request = recordedRequest({
      url: '/v1/orders',
      method: 'POST',
      bodyText: '',
      headers: { 'X-Request-Id': 'req-42', 'content-TYPE': 'application/json' },
    });

    expect(request.headers).toEqual({ 'x-request-id': 'req-42', 'content-type': 'application/json' });
  });

  it('are empty when the journal carries none', () => {
    expect(recordedRequest({ url: '/v1/orders', method: 'GET', bodyText: '' }).headers).toEqual({});
  });

  it('give the code the credentials the call carried', () => {
    const request = recordedRequest({
      url: '/v1/orders',
      method: 'GET',
      bodyText: '',
      headers: { Authorization: 'Bearer service-token', Cookie: 'session=abc' },
    });

    expect(request.headers['authorization']).toBe('Bearer service-token');
    expect(request.headers['cookie']).toBe('session=abc');
  });

  // A check that fails writes the observed calls with JSON.stringify, and that message reaches the report.
  it('never write a credential when the call is serialized', () => {
    const request = recordedRequest({
      url: '/v1/orders',
      method: 'GET',
      bodyText: '',
      headers: { Authorization: 'Bearer service-token', 'Proxy-Authorization': 'Basic proxy-secret', Cookie: 'session=abc', Accept: 'application/json' },
    });

    const serialized = JSON.stringify(request);

    expect(serialized).not.toContain('service-token');
    expect(serialized).not.toContain('proxy-secret');
    expect(serialized).not.toContain('session=abc');
    expect(JSON.parse(serialized).headers).toEqual({
      authorization: '<redacted>',
      'proxy-authorization': '<redacted>',
      cookie: '<redacted>',
      accept: 'application/json',
    });
  });
});

describe('the headers of a recorded request, in a project that shows a name the rule masks', () => {
  afterEach(() => declareSecretNames({}));

  // A failed assertion writes the calls itself, before the run masks what it publishes.
  it('still lose a credential shaped as one when they are written', () => {
    declareSecretNames({ show: ['authorization', 'x-trace'] });
    const request = recordedRequest({ url: '/v1/orders', method: 'GET', bodyText: '', headers: { Authorization: 'Bearer service-credential-0001', 'X-Trace': 't-1' } });

    expect(JSON.parse(JSON.stringify(request.headers))).toEqual({ authorization: 'Bearer <redacted>', 'x-trace': 't-1' });
  });
});
