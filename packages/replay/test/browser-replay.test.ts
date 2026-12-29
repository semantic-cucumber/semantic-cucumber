import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { BrowserReplay } from '../src/browser-replay';
import type { FetchAsset } from '../src/asset-refetcher';
import { fakePage } from './fake-page';

const logo: FetchAsset = async (url) =>
  url === 'http://localhost:4300/logo.svg' ? { contentType: 'image/svg+xml', bytes: new TextEncoder().encode('<svg/>') } : undefined;

describe('BrowserReplay', () => {
  it('hands subscribers the keyframe taken before each gesture', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    const received: Adapters.DomKeyframe[] = [];
    replay.onKeyframe((keyframe) => received.push(keyframe));

    await replay.beforeGesture({ verb: 'click', element: 'save' });

    expect(received.map((keyframe) => keyframe.gesture?.verb)).toEqual(['click']);
  });

  it('returns the outcome keyframe to the caller without broadcasting it to subscribers', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    const received: Adapters.DomKeyframe[] = [];
    replay.onKeyframe((keyframe) => received.push(keyframe));

    const keyframe = await replay.captureOutcome();

    expect(keyframe?.moment).toBe('outcome');
    expect(received).toEqual([]);
  });

  it('keeps the default page the browser opened on, with its resources', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    const received: Adapters.DomKeyframe[] = [];
    replay.onKeyframe((keyframe) => received.push(keyframe));
    expect(replay.startingPage()).toBeUndefined();

    await replay.captureStartingPage();

    expect(replay.startingPage()?.url).toBe('http://localhost:4300/tasks');
    expect(received).toEqual([]);
    expect(Object.keys((await replay.assets()).byUrl)).toEqual(['http://localhost:4300/logo.svg']);
  });

  it('keeps stylesheets once in the store and broadcasts only their reference, after collecting their resources', async () => {
    const replay = new BrowserReplay(fakePage({ styled: true }).scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    const received: Adapters.DomKeyframe[] = [];
    replay.onKeyframe((keyframe) => received.push(keyframe));

    await replay.beforeGesture({ verb: 'click', element: 'save' });
    const outcome = await replay.captureOutcome();
    const assets = await replay.assets();

    for (const keyframe of [received[0], outcome]) expect(JSON.stringify(keyframe?.snapshot)).toMatch(/"_cssText":"replay-css:[0-9a-f]{64}"/);
    const sheets = Object.values(assets.contents).filter((content) => content.contentType === 'text/css');
    expect(sheets.map((sheet) => Buffer.from(sheet.base64, 'base64').toString())).toEqual(['body { background: url("http://localhost:4300/bg.png") }']);
    expect(assets.missing).toEqual(['http://localhost:4300/bg.png']);
  });

  it('collects the resources referenced by the captured keyframes', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    await replay.captureOutcome();

    const assets = await replay.assets();

    expect(Object.keys(assets.byUrl)).toEqual(['http://localhost:4300/logo.svg']);
    expect(assets.missing).toEqual([]);
  });

  it('reports a referenced resource nothing could obtain', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: async () => undefined, rrwebBundle: () => '' });
    await replay.captureOutcome();

    expect((await replay.assets()).missing).toEqual(['http://localhost:4300/logo.svg']);
  });

  it('keeps an image the page shows through a blob address, read in the page while it lives', async () => {
    const page = fakePage({ blobPhoto: { readable: true } });
    const replay = new BrowserReplay(page.scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    await replay.captureOutcome();
    await replay.captureOutcome();

    const assets = await replay.assets();

    expect(assets.byUrl['blob:http://localhost:4300/photo-1']).toBeDefined();
    expect(Object.values(assets.contents).map((content) => content.contentType)).toContain('image/png');
    expect(assets.missing).toEqual([]);
    expect(page.calls.filter((call) => call.source.includes('readAsDataURL'))).toHaveLength(1);
  });

  it('reports a blob address the page could no longer read', async () => {
    const replay = new BrowserReplay(fakePage({ blobPhoto: { readable: false } }).scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    await replay.captureOutcome();

    expect((await replay.assets()).missing).toEqual(['blob:http://localhost:4300/photo-1']);
  });

  it('prefers an intercepted response to downloading again', async () => {
    let downloads = 0;
    const replay = new BrowserReplay(fakePage().scripting, {
      fetchAsset: async () => {
        downloads += 1;
        return undefined;
      },
      rrwebBundle: () => '',
    });
    replay.acceptResponse('http://localhost:4300/logo.svg', 'image/svg+xml', Promise.resolve(new TextEncoder().encode('<svg/>')));

    await replay.captureOutcome();
    const assets = await replay.assets();

    expect(downloads).toBe(0);
    expect(assets.missing).toEqual([]);
  });

  it('returns the assets even when a response or a download never comes, reporting what is missing', async () => {
    const never = new Promise<never>(() => undefined);
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: () => never, rrwebBundle: () => '', assetDeadlineMs: 20 });
    replay.acceptResponse('http://localhost:4300/cut-short.css', 'text/css', never);

    await replay.captureOutcome();
    const assets = await replay.assets();

    expect(assets.byUrl).toEqual({});
    expect(assets.missing).toContain('http://localhost:4300/logo.svg');
  });

  it('broadcasts nothing when the page cannot be captured', async () => {
    const replay = new BrowserReplay(fakePage({ failing: true }).scripting, { fetchAsset: logo, rrwebBundle: () => '' });
    const received: Adapters.DomKeyframe[] = [];
    replay.onKeyframe((keyframe) => received.push(keyframe));

    await replay.beforeGesture({ verb: 'click', element: 'save' });

    expect(received).toEqual([]);
  });

  it('waits for the bodies of intercepted responses still being read', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: async () => undefined, rrwebBundle: () => '' });
    let deliver: (bytes: Uint8Array) => void = () => undefined;
    replay.acceptResponse('http://a/late.png', 'image/png', new Promise((resolve) => (deliver = resolve)));

    const pending = replay.assets();
    deliver(new Uint8Array([1]));

    expect(Object.keys((await pending).byUrl)).toEqual(['http://a/late.png']);
  });

  it('follows the fonts of a stylesheet received by interception', async () => {
    const font: FetchAsset = async (url) =>
      url === 'http://b/fonts/bold.woff2' ? { contentType: 'font/woff2', bytes: new Uint8Array([2]) } : undefined;
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: font, rrwebBundle: () => '' });
    const css = new TextEncoder().encode('@font-face { src: url(fonts/bold.woff2) }');

    replay.acceptResponse('http://b/theme.css', 'text/css', Promise.resolve(css));

    expect(Object.keys((await replay.assets()).byUrl).sort()).toEqual(['http://b/fonts/bold.woff2', 'http://b/theme.css']);
  });

  it('ignores an intercepted response whose body is unreadable', async () => {
    const replay = new BrowserReplay(fakePage().scripting, { fetchAsset: async () => undefined, rrwebBundle: () => '' });
    replay.acceptResponse('http://a/redirect', 'image/png', Promise.reject(new Error('no body')));

    expect((await replay.assets()).byUrl).toEqual({});
  });
});
