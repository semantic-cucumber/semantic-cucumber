import { EventEmitter } from 'node:events';
import type { Request } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { PageCalls } from '../src/page-calls';

/** A page whose calls the test starts and ends, on a clock that moves only when the wait pauses. */
function followedPage(applicationOrigins?: readonly string[]) {
  let now = 0;
  let shown = 'http://localhost:4201/';
  const mainFrame = {};
  const page = Object.assign(new EventEmitter(), { mainFrame: () => mainFrame, url: () => shown });
  const calls = new PageCalls({ now: () => now, pause: async (ms) => void (now += ms), applicationOrigins: applicationOrigins && (() => applicationOrigins) });
  calls.follow(page as never);
  const request = (resourceType: string, url: string, navigation: boolean) =>
    ({ resourceType: () => resourceType, url: () => url, isNavigationRequest: () => navigation, frame: () => mainFrame }) as unknown as Request;
  const started = (call: Request) => {
    page.emit('request', call);
    return { end: () => void page.emit('requestfinished', call), fail: () => void page.emit('requestfailed', call) };
  };
  return {
    calls,
    now: () => now,
    pass: (ms: number) => void (now += ms),
    start: (resourceType = 'fetch', url = 'http://localhost:4201/api/orders') => started(request(resourceType, url, false)),
    /** A new document asked by the main frame, and committed: what the old one still had under way is dropped by the browser. */
    navigate: (url: string) => {
      const navigation = started(request('document', url, true));
      return {
        ...navigation,
        commit: () => {
          shown = url;
          page.emit('framenavigated', mainFrame);
        },
      };
    },
    /** A change of address within the document, as `pushState` makes it. */
    pushState: (url: string) => {
      shown = url;
      page.emit('framenavigated', mainFrame);
    },
  };
}

describe('the calls of a page, waited for until it settles', () => {
  it('lets a page quiet for long enough be touched at once', async () => {
    const page = followedPage();
    page.pass(500);

    await page.calls.settled(100, 3000);

    expect(page.now()).toBe(500);
  });

  it('waits for a call under way, then for the quiet after it', async () => {
    const page = followedPage();
    const call = page.start();
    const wait = page.calls.settled(100, 3000);
    page.pass(400);
    call.end();
    await wait;

    expect(page.now()).toBeGreaterThanOrEqual(500);
    expect(page.now()).toBeLessThan(700);
  });

  it('counts a failed call as ended', async () => {
    const page = followedPage();
    page.start().fail();

    await page.calls.settled(100, 3000);

    expect(page.now()).toBeLessThan(200);
  });

  it('stops waiting at its bound when a call never ends, as a page that keeps calling', async () => {
    const page = followedPage();
    page.start();

    await page.calls.settled(100, 3000);

    expect(page.now()).toBeGreaterThanOrEqual(3000);
    expect(page.now()).toBeLessThan(3100);
  });

  // A server-sent event stream stays open for the life of the page: counted, it would hold every wait to its bound.
  it('leaves out a stream of server-sent events, which never ends', async () => {
    const page = followedPage();
    page.start('eventsource');

    await page.calls.settled(100, 3000);

    expect(page.now()).toBeLessThan(200);
  });

  // An image the page removed before it loaded ends for the browser without a word: counted, it would hold every wait
  // of that page to its ceiling.
  it.each(['image', 'media', 'font', 'stylesheet', 'websocket', 'ping', 'manifest', 'other'])('does not wait for a %s, which carries nothing the page renders or writes from', async (resourceType) => {
    const page = followedPage();
    page.start(resourceType);
    page.pass(500);

    await page.calls.settled(100, 3000);

    expect(page.now()).toBe(500);
  });

  it.each(['document', 'script', 'xhr', 'fetch'])('waits for a %s under way', async (resourceType) => {
    const page = followedPage();
    const call = page.start(resourceType);
    const wait = page.calls.settled(100, 3000);
    page.pass(400);
    call.end();
    await wait;

    expect(page.now()).toBeGreaterThanOrEqual(500);
  });

  // Chromium drops the calls of a document it leaves without a word: Playwright's own networkidle forgets them at the commit.
  describe('across a change of document', () => {
    it('forgets the calls of the document left, which never end', async () => {
      const page = followedPage();
      page.start();
      const navigation = page.navigate('http://localhost:4201/orders');
      navigation.commit();
      navigation.end();

      await page.calls.settled(100, 3000);

      expect(page.now()).toBeLessThan(200);
    });

    it('still waits for the document under way and for the calls of the new one', async () => {
      const page = followedPage();
      page.start();
      const navigation = page.navigate('http://localhost:4201/orders');
      navigation.commit();
      const call = page.start('fetch', 'http://localhost:4201/api/orders');
      navigation.end();

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
      call.end();
    });

    it('forgets nothing at a change of address within the document', async () => {
      const page = followedPage();
      page.start();
      page.pushState('http://localhost:4201/orders?page=2');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
    });

    // A download, or an answer 204, ends without replacing the document shown.
    it('forgets nothing at a change of address after a navigation that ended without replacing the page', async () => {
      const page = followedPage();
      page.start();
      page.navigate('http://localhost:4201/export').end();
      page.pushState('http://localhost:4201/orders?page=2');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
    });

    it('forgets nothing at a change of address after a navigation that was cancelled', async () => {
      const page = followedPage();
      page.start();
      page.navigate('http://localhost:4201/download').fail();
      page.pushState('http://localhost:4201/orders?page=2');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
    });
  });

  // A chat or an analytics service the page loads tells nothing of what the act did, and may never answer in a test.
  describe('the calls that hold the page', () => {
    it('are those to the page shown and to the origins of the application, not those to a service of others', async () => {
      const page = followedPage(['http://localhost:8081']);
      page.start('script', 'https://chat.example.net/widget.js');
      page.start('fetch', 'https://chat.example.net/api/visitor');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBeLessThan(200);
    });

    // Intercepted in the browser, any host may be the application's: none is set apart.
    it('are every call when the origins of the application are not told, as under interception', async () => {
      const page = followedPage();
      page.start('fetch', 'https://api.example.net/orders');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
    });

    it('wait for the mocks served on another port of the same host', async () => {
      const page = followedPage(['http://localhost:8081']);
      page.start('fetch', 'http://localhost:8081/api/products');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
    });

    it('wait for the document the main frame asks, wherever it goes, as a sign-in at an identity provider', async () => {
      const page = followedPage();
      page.navigate('https://login.example.net/authorize');

      await page.calls.settled(100, 3000);

      expect(page.now()).toBe(3000);
    });
  });
});

