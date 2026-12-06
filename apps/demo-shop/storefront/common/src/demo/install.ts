import { CART_KEY, SAVED_FOR_LATER_KEY } from '../cart';
import { LIVE_PATH, type ParcelNews } from '../live';
import { expiredSessionCookie } from '../session';
import { createDemoBackend, type DemoBackend } from './backend';
import type { DemoResponse } from './http';

const TICK_MS = 1000;

/**
 * Puts the demo's services behind the page: `/api/…` is answered in the browser, the live channel too. Only the
 * demo build calls it; the integration tests answer the network themselves, which this would bypass.
 */
export function installDemoBackend(): void {
  const backend = createDemoBackend(localStorage, () => Date.now());
  answerApiCalls(backend);
  const live = openLiveChannel();
  const beat = (): void => backend.tick().forEach((news) => live.push(news));
  beat();
  setInterval(beat, TICK_MS);
  document.addEventListener('DOMContentLoaded', () => showDemoRibbon(backend));
  if (document.readyState !== 'loading') showDemoRibbon(backend);
}

function answerApiCalls(backend: DemoBackend): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    await pause(networkDelay());
    const answer = backend.answer({
      method: init?.method ?? 'GET',
      url,
      body: typeof init?.body === 'string' ? init.body : null,
      authorization: new Headers(init?.headers).get('Authorization'),
    });
    return responseOf(answer);
  };
}

// A shop that answers at once feels like a mock-up: a short, uneven wait feels like a network.
function networkDelay(): number {
  return 120 + Math.random() * 280;
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function responseOf(answer: DemoResponse): Response {
  if (answer.body === undefined) return new Response(null, { status: answer.status });
  return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } });
}

/** The socket the app opens on `/live`: it receives what the demo's clock pushes. Every other socket is a real one. */
class LiveSocket extends EventTarget {
  static readonly open = new Set<LiveSocket>();
  readyState: number = WebSocket.OPEN;
  onmessage: ((event: MessageEvent) => void) | null = null;

  constructor(readonly url: string) {
    super();
    LiveSocket.open.add(this);
  }

  send(): void {
    // The demo's clock pushes every parcel's news: the page itself drops those of an order it muted.
  }

  close(): void {
    this.readyState = WebSocket.CLOSED;
    LiveSocket.open.delete(this);
  }

  receive(frame: string): void {
    const event = new MessageEvent('message', { data: frame });
    this.dispatchEvent(event);
    this.onmessage?.(event);
  }
}

function openLiveChannel(): { push(news: ParcelNews): void } {
  const RealWebSocket = window.WebSocket;
  window.WebSocket = new Proxy(RealWebSocket, {
    construct(target, args: [string | URL, (string | string[])?]) {
      const url = new URL(String(args[0]), location.href);
      return url.pathname === LIVE_PATH ? new LiveSocket(url.href) : Reflect.construct(target, args);
    },
  });
  return {
    push(news: ParcelNews): void {
      const frame = JSON.stringify(
        news.kind === 'shipped' ? { type: 'orderShipped', orderId: news.orderId, trackingNumber: news.trackingNumber } : { type: 'orderDelivered', orderId: news.orderId },
      );
      LiveSocket.open.forEach((socket) => socket.receive(frame));
    },
  };
}

/** Who to sign in as, and a way back to the shop as it first was. Outside the app's own markup. */
function showDemoRibbon(backend: DemoBackend): void {
  if (document.getElementById('demo-ribbon') !== null) return;
  const ribbon = document.createElement('aside');
  ribbon.id = 'demo-ribbon';
  ribbon.setAttribute('aria-label', 'Demo shop');
  ribbon.style.cssText =
    'position:fixed;left:16px;bottom:16px;z-index:50;display:flex;gap:10px;align-items:center;padding:8px 14px;border-radius:999px;' +
    'background:#1d2652;color:#fff;font:600 13px/1.3 Nunito,system-ui,sans-serif;box-shadow:0 8px 24px rgba(20,24,60,.25);max-width:calc(100vw - 32px)';
  const text = document.createElement('span');
  text.textContent = 'Demo shop · sign in as alice@demo-shop.test or merch@demo-shop.test, password “demo”';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset the demo';
  reset.style.cssText = 'border:none;border-radius:999px;padding:4px 10px;background:#ff5a36;color:#fff;font:inherit;cursor:pointer;white-space:nowrap';
  reset.addEventListener('click', () => {
    backend.reset();
    [CART_KEY, SAVED_FOR_LATER_KEY].forEach((key) => localStorage.removeItem(key));
    document.cookie = expiredSessionCookie();
    location.assign('/');
  });
  ribbon.append(text, reset);
  document.body.append(ribbon);
}
