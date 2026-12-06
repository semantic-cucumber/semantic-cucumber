import { describe, expect, it } from 'vitest';

import { boxChainsOfPage, gaugesOfPage, mapDataOfPage, modelOfPage } from './served-project';

describe('the model a served report page embeds', () => {
  it('is read as the page reads it, a closing script tag escaped inside it', () => {
    const page = '<html><head></head><body><script id="report" type="application/json">{"project":"orders","note":"<\\/script>"}</script><script>x</script></body></html>';

    expect(modelOfPage(page)).toEqual({ project: 'orders', note: '</script>' });
  });

  it('says what the server answered when the page embeds no model', () => {
    expect(() => modelOfPage('No project of this server declares it.')).toThrow('No project of this server declares it.');
  });
});

describe('the gauges a served home draws', () => {
  it('are read by their label, with their fraction when they have one', () => {
    const page =
      '<div class="gauge"><span class="gauge-l" data-shown="glance.gauges.0.label">Actions touched</span><span class="gauge-n" data-shown="glance.gauges.0.percent">64%</span><span class="gauge-f" data-shown="glance.gauges.0.fraction">50/78</span><span class="meter"><span class="meter-fill t-mid" style="width:64%"></span></span></div><div class="gauge" data-metric="semantic" role="button" tabindex="0"><span class="gauge-l" data-shown="glance.gauges.1.label">Semantic migration</span><span class="gauge-n" data-shown="glance.gauges.1.percent">80%</span><span class="meter"></span></div>';

    expect(gaugesOfPage(page)).toEqual({ 'Actions touched': { percent: '64%', fraction: '50/78' }, 'Semantic migration': { percent: '80%' } });
  });
});

const deskView = (map: unknown) => `<main id="desk"></main><script type="application/json" data-view id="deskView">${JSON.stringify({ application: 'demo-shop', map })}</script>`;

describe('the chains a served Box page lists', () => {
  it('are read from the map data the desk of the page embeds', () => {
    const page = deskView({ data: { chains: [{ eventId: 'OrderConfirmed', route: ['inventory'] }] } });

    expect(boxChainsOfPage(page)).toEqual([{ eventId: 'OrderConfirmed', route: ['inventory'] }]);
  });

  it('says what the server answered when the page embeds no Box', () => {
    expect(() => boxChainsOfPage('Unknown application.')).toThrow('Unknown application.');
  });

  it('says the application has no map when the desk embeds none', () => {
    expect(() => boxChainsOfPage(deskView(null))).toThrow('no map');
  });
});

describe('the data the map of a served application reads', () => {
  it('says its texts in English, as the page says them', () => {
    const page = deskView({
      data: {
        chains: [],
        calls: [{ routes: [{ text: { key: 'exchange.route.played', params: { route: 'GET /products/:sku', calls: { key: 'exchange.route.calls', params: { count: 7 } }, scenarios: { key: 'exchange.route.scenarios', params: { count: 2 } } } } }] }],
        incoming: [{ said: [{ key: 'exchange.incoming.producer', params: { to: '@demo-shop/notifications', producer: 'customers' } }], eventIds: ['CustomerRegistered'] }],
      },
    });

    const data = mapDataOfPage(page);

    expect(data.calls[0]!.routes[0]!.text).toBe('GET /products/:sku · 7 calls in 2 scenarios');
    expect(data.incoming[0]!.eventIds).toEqual(['CustomerRegistered']);
    expect(data.incoming[0]!.said).toEqual(['Their emitter, as @demo-shop/notifications declares it: customers; no service of the application bears that name.']);
  });
});
