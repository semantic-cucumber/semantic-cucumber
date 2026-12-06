import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, BrowserDriver, Drivers, Systems, message, WiremockDriver, httpDriver, type BrowserClient, type BrowserNetwork } from '@semantic-cucumber/system';
import { pushDriver, browserDriver } from '@semantic-cucumber/system/internal';
import { Playwright, front } from '../src/index';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// `activate()` writes to the global registry.
afterEach(() => Drivers.forget());

// Only the network is implemented: the rest of `BrowserClient` is never called by `front()`.
function fakeClient() {
  const sent: string[] = [];
  const listeners: ((frame: string) => void)[] = [];
  let armedGlob: string | undefined;
  let routes = 0;
  const network: BrowserNetwork = {
    async route() {},
    routeWebSocket(urlGlob) {
      armedGlob = urlGlob;
      routes += 1;
      return {
        send: async (message) => {
          sent.push(message);
        },
        onMessage: (listener) => {
          listeners.push(listener);
        },
      };
    },
  };
  return {
    client: network as unknown as BrowserClient & BrowserNetwork,
    sent,
    armedGlob: () => armedGlob,
    routes: () => routes,
    pageSends: (frame: string) => listeners.forEach((listener) => listener(frame)),
  };
}

describe('front() builds the infra from the client', () => {
  it('front({ baseUrl }) builds the reference client', () => {
    expect(front({ baseUrl: 'http://localhost:4300' }).client).toBeInstanceOf(PlaywrightBrowserClient);
  });

  it('front({ client }) keeps the given client, typed as given', () => {
    const { client } = fakeClient();
    expect(front({ client }).client).toBe(client);
  });

  it('registers nothing before activate()', () => {
    const { client } = fakeClient();
    front({ client });
    expect(() => browserDriver()).toThrow(/No "browser" driver/);
  });

  it('always activates the browser driver, drawn from the client', () => {
    const { client } = fakeClient();
    front({ client }).withApi('interception').activate();
    expect(browserDriver()).toBeInstanceOf(BrowserDriver);
  });

  it('withApi("interception") registers the external API through the client’s network interception', () => {
    const { client } = fakeClient();
    front({ client }).withApi('interception').activate();
    expect(httpDriver()).toBeInstanceOf(BrowserApiDriver);
  });

  it('withApi({ baseUrl }) registers the external API through a real WireMock server', () => {
    const { client } = fakeClient();
    front({ client }).withApi({ baseUrl: 'http://localhost:8081' }).activate();
    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
  });

  it('refuses a second withApi rather than replacing the first, naming both', () => {
    const { client } = fakeClient();
    expect(() => front({ client }).withApi('interception').withApi({ baseUrl: 'http://localhost:8081' })).toThrow(
      /withApi is declared twice[\s\S]*interception[\s\S]*http:\/\/localhost:8081/,
    );
  });

  it('registers no http driver without withApi, as a bare back() does', () => {
    const { client } = fakeClient();
    front({ client }).activate();
    expect(browserDriver()).toBeInstanceOf(BrowserDriver);
    expect(() => httpDriver()).toThrow(/No "http" driver/);
  });
});

describe('front() event transport', () => {
  it('has no event transport without .withPush', () => {
    const { client } = fakeClient();
    expect(front({ client }).publishEvent).toBeUndefined();
  });

  it('.withPush(\'websocket\') arms the interception and wires a publishEvent that pushes the frame', async () => {
    const { client, sent, armedGlob } = fakeClient();
    const infra = front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} });

    expect(armedGlob()).toBe('**/live');
    await infra.publishEvent?.({ topic: 'activity', message: { type: 'teammateActivity' }, headers: {} });
    expect(sent).toEqual([JSON.stringify({ type: 'teammateActivity' })]);
  });

  // The format of a message is its producer's, declared where its channel is.
  it('carries the message factories its push channel declares', () => {
    const { client } = fakeClient();
    const relay = (eventName: string, payload: unknown) => ({ type: eventName, ...(payload as object) });

    expect(front({ client }).withPush('websocket', { url: '**/live', messageFactories: { relay } }).messageFactories).toEqual({ relay });
    expect(front({ client }).messageFactories).toBeUndefined();
  });

  it('names the event channel: WebSocket when intercepted, else the one the client declares, nothing if it declares none', () => {
    const { client } = fakeClient();
    expect(front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} }).eventChannel).toBe('WebSocket');

    const network: BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const pushing = (extra: object) => Object.assign({}, network, { async pushEvent() {} }, extra) as unknown as BrowserClient & BrowserNetwork;
    expect(front({ client: pushing({ pushChannel: 'SSE' }) }).withPush('client', { messageFactories: {} }).eventChannel).toBe('SSE');
    expect(front({ client: pushing({}) }).withPush('client', { messageFactories: {} }).eventChannel).toBeUndefined();
  });

  it('observes what the page sends on the socket a .withPush(\'websocket\') intercepts, through a PushChannel view', async () => {
    const { client, pageSends } = fakeClient();
    front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} }).activate();
    const live = Systems.PushChannel.create({ name: 'live', messages: { subscribe: message<{ room: string }>('subscribe') } });
    await live.watch();
    const mark = await live.messages.subscribe.mark();

    pageSends(JSON.stringify({ type: 'subscribe', room: 'order-1' }));
    pageSends(JSON.stringify({ type: 'typing' }));

    expect(await live.messages.subscribe.since(mark)).toEqual([{ room: 'order-1' }]);
    expect(live.messages.subscribe.name).toBe('live:subscribe');
  });

  it('pushes to the page and observes it on one interception of its socket', async () => {
    const { client, routes } = fakeClient();
    front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} }).activate();

    expect(routes()).toBe(1);
  });

  it('reads the subject of the page\'s frames where the declaration says', async () => {
    const { client, pageSends } = fakeClient();
    front({ client }).withPush('websocket', { url: '**/live', messageFactories: {}, subjectField: 'event' }).activate();
    const live = Systems.PushChannel.create({ name: 'live', messages: { ack: message<{ id: number }>('ack') } });
    await live.watch();
    const mark = await live.messages.ack.mark();

    pageSends(JSON.stringify({ event: 'ack', id: 3 }));

    expect(await live.messages.ack.since(mark)).toEqual([{ id: 3 }]);
  });

  it('observes nothing the page sends when the client pushes itself without seeing what the page sends: its socket is not intercepted', () => {
    const network: BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const client = Object.assign(network, { async pushEvent() {} }) as unknown as BrowserClient & BrowserNetwork;
    front({ client }).withPush('client', { messageFactories: {} }).activate();

    expect(() => pushDriver()).toThrow(/No "push" driver/);
  });

  it('observes what the page sends through a client that pushes itself, when that client sees what the page sends', async () => {
    let onPageSent: ((sent: { subject: string; body: unknown }) => void) | undefined;
    const network: BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const pageSends = {
      async open(onMessage: (sent: { subject: string; body: unknown }) => void) {
        onPageSent = onMessage;
      },
      async close() {},
    };
    const client = Object.assign(network, { async pushEvent() {}, pageSends }) as unknown as BrowserClient & BrowserNetwork;
    front({ client }).withPush('client', { messageFactories: {} }).activate();
    const live = Systems.PushChannel.create({ name: 'live', messages: { orderShipped: message<{ orderId: string }>('order_shipped') } });
    await live.watch();
    const mark = await live.messages.orderShipped.mark();

    onPageSent!({ subject: 'order_shipped', body: { orderId: 'order-1' } });

    expect(await live.messages.orderShipped.since(mark)).toEqual([{ orderId: 'order-1' }]);
  });

  it('is immutable: .withPush returns a new adapter and leaves the original without transport', () => {
    const { client } = fakeClient();
    const bare = front({ client });

    expect(bare.withPush('websocket', { url: '**/live', messageFactories: {} })).not.toBe(bare);
    expect(bare.publishEvent).toBeUndefined();
  });

  // A client that pushes into the page (on a real front: in-page injection) is a channel declared like the others.
  it('pushes through the client a .withPush(\'client\') declares, with its factories', async () => {
    const pushed: [string, unknown][] = [];
    const network: BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const client = Object.assign(network, {
      async pushEvent(topic: string, message: unknown) {
        pushed.push([topic, message]);
      },
    }) as unknown as BrowserClient & BrowserNetwork;
    const verbatim = (_type: string, payload: unknown) => payload;

    const infra = front({ client }).withPush('client', { messageFactories: { verbatim } });

    await infra.publishEvent?.({ topic: 'product.updated', message: { id: 'p1' }, headers: {} });
    expect(pushed).toEqual([['product.updated', { id: 'p1' }]]);
    expect(infra.messageFactories).toEqual({ verbatim });
  });

  it('pushes nothing through a client no .withPush declares', () => {
    const network: BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const client = Object.assign(network, { async pushEvent() {} }) as unknown as BrowserClient & BrowserNetwork;

    expect(front({ client }).publishEvent).toBeUndefined();
  });

  it('refuses .withPush(\'client\') for a client that cannot push', () => {
    const { client } = fakeClient();

    expect(() => front({ client }).withPush('client', { messageFactories: {} })).toThrow(
      ".withPush('client') needs a client that pushes into the page: give it pushEvent(topic, message), or intercept the page's socket with .withPush('websocket', { url }).",
    );
  });
});

describe('the Playwright namespace', () => {
  it('exposes the front builder under `Playwright.`', () => {
    expect(Playwright.front).toBe(front);
  });
});
