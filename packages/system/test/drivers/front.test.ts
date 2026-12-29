import { afterEach, describe, expect, it } from 'vitest';
import { front, Systems, pushMessage } from '../../src/index';
import { BrowserApiDriver } from '../../src/browser/browser-api.driver';
import { BrowserDriver } from '../../src/browser/browser.driver';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import type { Adapters } from '../../src/adapters';
import { httpDriver, forgetDrivers, pushDriver, browserDriver } from '../../src/internal';
import { WATCH_VIEW } from '../../src/core/view-lifecycle';

// `activate()` writes to the global registry.
afterEach(() => forgetDrivers());

// Only the network is implemented: the rest of `BrowserClient` is never called by `front()`.
function fakeClient() {
  const sent: string[] = [];
  const listeners: ((frame: string) => void)[] = [];
  let armedGlob: string | undefined;
  let routes = 0;
  const network: Adapters.BrowserNetwork = {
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
    client: network as unknown as Adapters.BrowserClient & Adapters.BrowserNetwork,
    sent,
    armedGlob: () => armedGlob,
    routes: () => routes,
    pageSends: (frame: string) => listeners.forEach((listener) => listener(frame)),
  };
}

describe('front() builds the infra from the client', () => {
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
    front({ client }).withExternalApis('interception').activate();
    expect(browserDriver()).toBeInstanceOf(BrowserDriver);
  });

  it('withExternalApis("interception") registers the external API through the client’s network interception', () => {
    const { client } = fakeClient();
    front({ client }).withExternalApis('interception').activate();
    expect(httpDriver()).toBeInstanceOf(BrowserApiDriver);
  });

  it('withExternalApis({ mockUrl }) registers the external API through a real WireMock server', () => {
    const { client } = fakeClient();
    front({ client }).withExternalApis({ mockUrl: 'http://localhost:8081' }).activate();
    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
  });

  it('refuses a second withExternalApis rather than replacing the first, naming both', () => {
    const { client } = fakeClient();
    expect(() => front({ client }).withExternalApis('interception').withExternalApis({ mockUrl: 'http://localhost:8081' })).toThrow(
      /withExternalApis is declared twice[\s\S]*interception[\s\S]*http:\/\/localhost:8081/,
    );
  });

  it('registers no http driver without withExternalApis, as a bare back() does', () => {
    const { client } = fakeClient();
    front({ client }).activate();
    expect(browserDriver()).toBeInstanceOf(BrowserDriver);
    expect(() => httpDriver()).toThrow(/No "http" driver/);
  });
});

describe('front() message transport', () => {
  it('has no message transport without .withPush', () => {
    const { client } = fakeClient();
    expect(front({ client }).publishMessage).toBeUndefined();
  });

  it('.withPush(\'websocket\') arms the interception and wires a publishMessage that pushes the frame', async () => {
    const { client, sent, armedGlob } = fakeClient();
    const infra = front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} });

    expect(armedGlob()).toBe('**/live');
    await infra.publishMessage?.({ topic: 'activity', body: { type: 'teammateActivity' }, headers: {} });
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

    const network: Adapters.BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const pushing = (extra: object) => Object.assign({}, network, { async sendMessageToPage() {} }, extra) as unknown as Adapters.BrowserClient & Adapters.BrowserNetwork;
    expect(front({ client: pushing({ pushChannel: 'SSE' }) }).withPush('client', { messageFactories: {} }).eventChannel).toBe('SSE');
    expect(front({ client: pushing({}) }).withPush('client', { messageFactories: {} }).eventChannel).toBeUndefined();
  });

  it('observes what the page sends on the socket a .withPush(\'websocket\') intercepts, through a PushChannel view', async () => {
    const { client, pageSends } = fakeClient();
    front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} }).activate();
    const live = Systems.PushChannel.create({ name: 'live', messages: { subscribe: pushMessage<{ room: string }>('subscribe') } });
    await live[WATCH_VIEW]();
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
    const live = Systems.PushChannel.create({ name: 'live', messages: { ack: pushMessage<{ id: number }>('ack') } });
    await live[WATCH_VIEW]();
    const mark = await live.messages.ack.mark();

    pageSends(JSON.stringify({ event: 'ack', id: 3 }));

    expect(await live.messages.ack.since(mark)).toEqual([{ id: 3 }]);
  });

  it('observes nothing the page sends when the client pushes itself without seeing what the page sends: its socket is not intercepted', () => {
    const network: Adapters.BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const client = Object.assign(network, { async sendMessageToPage() {} }) as unknown as Adapters.BrowserClient & Adapters.BrowserNetwork;
    front({ client }).withPush('client', { messageFactories: {} }).activate();

    expect(() => pushDriver()).toThrow(/No "push" driver/);
  });

  it('observes what the page sends through a client that pushes itself, when that client sees what the page sends', async () => {
    let onPageSent: ((sent: { subject: string; body: unknown }) => void) | undefined;
    const network: Adapters.BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const pageSends = {
      async open(onMessage: (sent: { subject: string; body: unknown }) => void) {
        onPageSent = onMessage;
      },
      async close() {},
    };
    const client = Object.assign(network, { async sendMessageToPage() {}, pageSends }) as unknown as Adapters.BrowserClient & Adapters.BrowserNetwork;
    front({ client }).withPush('client', { messageFactories: {} }).activate();
    const live = Systems.PushChannel.create({ name: 'live', messages: { orderShipped: pushMessage<{ orderId: string }>('order_shipped') } });
    await live[WATCH_VIEW]();
    const mark = await live.messages.orderShipped.mark();

    onPageSent!({ subject: 'order_shipped', body: { orderId: 'order-1' } });

    expect(await live.messages.orderShipped.since(mark)).toEqual([{ orderId: 'order-1' }]);
  });

  it('refuses a second .withPush before it intercepts another socket', () => {
    const { client, routes } = fakeClient();
    const once = front({ client }).withPush('websocket', { url: '**/live', messageFactories: {} });

    expect(() => once.withPush('websocket', { url: '**/alerts', messageFactories: {} })).toThrow(/withPush is declared twice/);
    expect(routes()).toBe(1);
  });

  it('is immutable: .withPush returns a new adapter and leaves the original without transport', () => {
    const { client } = fakeClient();
    const bare = front({ client });

    expect(bare.withPush('websocket', { url: '**/live', messageFactories: {} })).not.toBe(bare);
    expect(bare.publishMessage).toBeUndefined();
  });

  // A client that pushes into the page (on a real front: in-page injection) is a channel declared like the others.
  it('pushes through the client a .withPush(\'client\') declares, with its factories', async () => {
    const pushed: [string, unknown][] = [];
    const network: Adapters.BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const client = Object.assign(network, {
      async sendMessageToPage(topic: string, message: unknown) {
        pushed.push([topic, message]);
      },
    }) as unknown as Adapters.BrowserClient & Adapters.BrowserNetwork;
    const verbatim = (_type: string, payload: unknown) => payload;

    const infra = front({ client }).withPush('client', { messageFactories: { verbatim } });

    await infra.publishMessage?.({ topic: 'product.updated', body: { id: 'p1' }, headers: {} });
    expect(pushed).toEqual([['product.updated', { id: 'p1' }]]);
    expect(infra.messageFactories).toEqual({ verbatim });
  });

  it('pushes nothing through a client no .withPush declares', () => {
    const network: Adapters.BrowserNetwork = { async route() {}, routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }) };
    const client = Object.assign(network, { async sendMessageToPage() {} }) as unknown as Adapters.BrowserClient & Adapters.BrowserNetwork;

    expect(front({ client }).publishMessage).toBeUndefined();
  });

  it('refuses .withPush(\'client\') for a client that cannot push', () => {
    const { client } = fakeClient();

    expect(() => front({ client }).withPush('client', { messageFactories: {} })).toThrow(
      ".withPush('client') needs a client that pushes into the page. Give it sendMessageToPage(topic, message), or intercept the page's socket with .withPush('websocket', { url, messageFactories }).",
    );
  });
});
