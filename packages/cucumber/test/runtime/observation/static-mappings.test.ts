import { describe, expect, it } from 'vitest';
import { type RecordedRequest } from '@semantic-cucumber/system';
import { recordedRequest } from '@semantic-cucumber/system/internal';
import { StaticMappings } from '../../../src/runtime/observation/static-mappings';

const servedBy = (method: string, url: string, mapping?: string): RecordedRequest =>
  recordedRequest({ method, url, bodyText: '', ...(mapping === undefined ? {} : { servedBy: { id: mapping } }) });

const routes = () => [{ method: 'POST', path: '/reservations', system: 'inventory', operation: 'reserve' }];

describe('the calls of the act a static mapping answered', () => {
  it('names the calls served by a mapping already there when the scenario began, with how many times', async () => {
    const mappings = new StaticMappings(async () => new Set(['static-1']), routes);
    await mappings.mark();

    const calls = [servedBy('POST', '/reservations', 'static-1'), servedBy('POST', '/reservations', 'static-1'), servedBy('GET', '/products/mug', 'static-1')];

    expect(mappings.served(calls)?.map(({ samples: _samples, ...call }) => call)).toEqual([
      { operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 2 },
      { method: 'GET', path: '/products/mug', count: 1 },
    ]);
  });

  it('keeps what each call sent and the answer the mapping served, the payload the reader opens', async () => {
    const mappings = new StaticMappings(async () => new Set(['static-1']), routes);
    await mappings.mark();
    const call = recordedRequest({ method: 'POST', url: '/reservations', bodyText: '{"sku":"mug-blue"}', contentType: 'application/json', responseStatus: 200, responseBodyText: '{"outcome":"RESERVED"}', responseContentType: 'application/json', servedBy: { id: 'static-1' } });

    const [sample] = mappings.served([call])?.[0]?.samples ?? [];

    expect(JSON.parse(sample ?? '{}')).toMatchObject({ method: 'POST', url: '/reservations', body: { sku: 'mug-blue' }, responseStatus: 200, responseBody: { outcome: 'RESERVED' } });
  });

  it('leaves out a call a mock of the scenario answered, and one no mapping answered', async () => {
    const mappings = new StaticMappings(async () => new Set(['static-1']), routes);
    await mappings.mark();

    expect(mappings.served([servedBy('POST', '/reservations', 'posted-by-a-given'), servedBy('POST', '/reservations')])).toEqual([]);
  });

  it('tells nothing when the mappings could not be read at the start, rather than calling every call static', async () => {
    const mappings = new StaticMappings(async () => {
      throw new Error('admin API down');
    }, routes);
    await mappings.mark();

    expect(mappings.served([servedBy('POST', '/reservations', 'static-1')])).toBeUndefined();
  });

  it('reads the mappings of each scenario anew: a suite reloading them gives them new ids', async () => {
    let reload = 0;
    const mappings = new StaticMappings(async () => new Set([`static-${++reload}`]), routes);
    await mappings.mark();
    await mappings.mark();

    expect(mappings.served([servedBy('POST', '/reservations', 'static-1')])).toEqual([]);
    expect(mappings.served([servedBy('POST', '/reservations', 'static-2')])).toHaveLength(1);
  });
});
