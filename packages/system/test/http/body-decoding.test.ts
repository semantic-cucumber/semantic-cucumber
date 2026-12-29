import { describe, expect, it } from 'vitest';
import { decodeBody, mediaTypeOf } from '../../src/http/body-decoding';
import { recordedRequest } from '../../src/http/external-api.driver';

describe('decodeBody — one rule for every body', () => {
  it('decodes a body announced as JSON, a +json type included', () => {
    expect(decodeBody('{"sku":"mug"}', 'application/json; charset=utf-8')).toEqual({ sku: 'mug' });
    expect(decodeBody('{"title":"Bad"}', 'application/problem+json')).toEqual({ title: 'Bad' });
  });

  it('says so when a body announced as JSON is not, showing the start of one that does not open like JSON', () => {
    expect(() => decodeBody('<html>', 'application/json')).toThrow('The body is announced as application/json, but it is not JSON. It starts with "<html>".');
  });

  it('never quotes a broken body that opens like JSON, nor the excerpt the parser gives of it', () => {
    const truncated = '{"user":"ada","password":"hunter2"';

    expect(() => decodeBody(truncated, 'application/json')).toThrow(`It has ${truncated.length} characters and opens like JSON.`);
    for (const broken of [truncated, '{"password":"hunter2', '{"password":hunter2}', '["hunter2"', '"hunter2']) {
      expect(() => decodeBody(broken, 'application/json')).toThrow(expect.objectContaining({ message: expect.not.stringContaining('unter2') }));
    }
  });

  it('quotes only what stands before the JSON of a broken body', () => {
    for (const broken of ['data: {"password":"hunter2', '<pre>{"token":"hunter2', 'HTTP 500 {"apiKey":"hunter2']) {
      expect(() => decodeBody(broken, 'application/json')).toThrow(expect.objectContaining({ message: expect.not.stringContaining('hunter2') }));
    }
    expect(() => decodeBody('HTTP 500 {"apiKey":', 'application/json')).toThrow('It starts with "HTTP 500 …".');
  });

  it('says where the reading stops when the parser gives it', () => {
    expect(() => decodeBody('{"sku":"mug",}', 'application/json')).toThrow('Reading stops at position 13.');
  });

  it('keeps as text a body declared of another type, even when it would parse', () => {
    expect(decodeBody('{"looks":"json"}', 'text/plain')).toBe('{"looks":"json"}');
    expect(decodeBody('sku=mug', 'application/x-www-form-urlencoded')).toBe('sku=mug');
    expect(decodeBody('<a/>', 'application/xml')).toBe('<a/>');
  });

  it('without a known type, decodes what parses and keeps the rest as text, like a DocString', () => {
    expect(decodeBody('[1,2]')).toEqual([1, 2]);
    expect(decodeBody('sku=mug')).toBe('sku=mug');
  });

  it('reads an empty body as no body', () => {
    expect(decodeBody('', 'application/json')).toBeUndefined();
    expect(decodeBody('')).toBeUndefined();
  });

  it('reads the media type without its parameters, whatever its case', () => {
    expect(mediaTypeOf('Application/JSON; charset=utf-8')).toBe('application/json');
    expect(mediaTypeOf('')).toBeUndefined();
  });
});

describe('recordedRequest', () => {
  it('gives the decoded body and the text as it left', () => {
    const request = recordedRequest({ url: '/r', method: 'POST', bodyText: '{"quantity":2}', responseBodyText: 'ok', responseContentType: 'text/plain' });

    expect(request.body).toEqual({ quantity: 2 });
    expect(request.bodyText).toBe('{"quantity":2}');
    expect(request.responseBody).toBe('ok');
  });

  it('fails only when the body announced as JSON is read, so the rest of the call stays readable', () => {
    const request = recordedRequest({ url: '/r', method: 'POST', bodyText: 'oops', contentType: 'application/json' });

    expect(request.url).toBe('/r');
    expect(() => request.body).toThrow(/announced as application\/json/);
  });

  it('carries no response body when the journal has none', () => {
    expect('responseBody' in recordedRequest({ url: '/r', method: 'GET', bodyText: '' })).toBe(false);
  });
});
