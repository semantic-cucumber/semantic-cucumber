import { describe, expect, it } from 'vitest';

import { exchangeLines, responseKey, servedExchangeOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/apis/api-compare';

const recorded = (call: Record<string, unknown>) => JSON.stringify({ method: 'GET', url: '/products/mug', body: '', ...call });
const labels = { noBody: 'no body', nonJson: 'body not JSON', uncaptured: 'answer not captured', servedFile: 'file {name} · {type} · {size} bytes' };

describe('the comparator of the APIs view', () => {
  it('compares the address the application called, not the route a mount point shortened it to', () => {
    expect(servedExchangeOf(recorded({ url: '/products/mug', calledUrl: '/catalog/products/mug', responseStatus: 200 }))?.url).toBe('/catalog/products/mug');
  });

  it('tells a 404 from a 503 when neither has a body', () => {
    const withdrawn = servedExchangeOf(recorded({ responseStatus: 404, responseBody: '' }))!;
    const down = servedExchangeOf(recorded({ responseStatus: 503, responseBody: '' }))!;
    expect(responseKey(withdrawn)).not.toBe(responseKey(down));
  });

  it('tells an answer without a body from an empty JSON object', () => {
    const none = servedExchangeOf(recorded({ responseStatus: 503, responseBody: '' }))!;
    const empty = servedExchangeOf(recorded({ responseStatus: 503, responseBody: '{}' }))!;
    expect(none.body).toEqual({ kind: 'none' });
    expect(empty.body).toEqual({ kind: 'json', text: '{}' });
    expect(responseKey(none)).not.toBe(responseKey(empty));
  });

  it('keeps a body that is not JSON as it was, said so', () => {
    const page = servedExchangeOf(recorded({ responseStatus: 502, responseBody: '<html>Bad gateway</html>' }))!;
    expect(exchangeLines(page, labels)).toBe('GET /products/mug\n\n→ 502\n(body not JSON)\n<html>Bad gateway</html>');
  });

  it('writes the request above the answer: method, address and body sent', () => {
    const reserved = servedExchangeOf(JSON.stringify({ method: 'POST', url: '/reservations', body: '{"sku":"mug"}', responseStatus: 200, responseBody: '{"outcome":"RESERVED"}' }))!;
    expect(exchangeLines(reserved, labels)).toBe('POST /reservations\n{\n  "sku": "mug"\n}\n\n→ 200\n{\n  "outcome": "RESERVED"\n}');
  });

  it('writes the text sent and answered as it went, from a run that records the bodies decoded', () => {
    const reserved = servedExchangeOf(
      JSON.stringify({ method: 'POST', url: '/reservations', body: { sku: 'mug' }, bodyText: '{"sku":"mug"}', responseStatus: 200, responseBody: { outcome: 'RESERVED' }, responseBodyText: '{"outcome":"RESERVED"}' }),
    )!;
    expect(exchangeLines(reserved, labels)).toBe('POST /reservations\n{\n  "sku": "mug"\n}\n\n→ 200\n{\n  "outcome": "RESERVED"\n}');
  });

  it('says an answer without a body in words, and one the run did not capture apart', () => {
    expect(exchangeLines(servedExchangeOf(recorded({ responseStatus: 503 }))!, labels)).toBe('GET /products/mug\n\n→ 503\n(no body)');
    expect(exchangeLines(servedExchangeOf(recorded({}))!, labels)).toBe('GET /products/mug\n\n→ ?\n(answer not captured)');
  });

  it('says a file a mock answered with by its name, type and size, never as an answer without a body', () => {
    const thumbnail = servedExchangeOf(recorded({ responseStatus: 200, responseFile: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 } }))!;
    expect(thumbnail.body).toEqual({ kind: 'file', file: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 } });
    expect(exchangeLines(thumbnail, labels)).toBe('GET /products/mug\n\n→ 200\n(file fixtures/beach.jpg · image/jpeg · 48213 bytes)');
  });

  it('tells two files apart, and a file from no body', () => {
    const beach = servedExchangeOf(recorded({ responseStatus: 200, responseFile: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 } }))!;
    const lighthouse = servedExchangeOf(recorded({ responseStatus: 200, responseFile: { name: 'fixtures/lighthouse.jpg', contentType: 'image/jpeg', size: 51002 } }))!;
    const none = servedExchangeOf(recorded({ responseStatus: 200 }))!;
    expect(new Set([responseKey(beach), responseKey(lighthouse), responseKey(none)]).size).toBe(3);
  });

  it('reads nothing from a sample that is not a recorded call', () => {
    expect(servedExchangeOf('{"before":{},"after":{}}')).toBeNull();
    expect(servedExchangeOf('not json')).toBeNull();
    expect(servedExchangeOf(undefined)).toBeNull();
  });
});
