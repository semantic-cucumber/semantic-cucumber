
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { ASSET_DEADLINE_MS, AssetRefetcher, type FetchAsset } from './asset-refetcher';
import { AssetStore } from './asset-store';
import { assetUrlsOf, blobUrlsOf, stylesheetUrlsOf } from './asset-urls';
import { withinDeadline } from './deadline';
import { type GestureAbout, KeyframeCapturer } from './keyframe-capturer';
import { rrwebBundle } from './page-agent';
import { extractStylesheets, linkServedStylesheets } from './stylesheet-extraction';
import { readPageBlobs } from './page-blobs';
import type { PageScripting } from './page-scripting';

export interface BrowserReplayOptions {
  /** Replaces the HTTP download of assets — for tests, or a tool with its own client. */
  readonly fetchAsset?: FetchAsset;
  /** Replaces the rrweb browser bundle read from disk — for tests. */
  readonly rrwebBundle?: () => string;
  /** How long one asset may take to arrive, response body or download, before it is given up. */
  readonly assetDeadlineMs?: number;
}

/**
 * The replay capture a browser client exposes, whatever the tool behind it. The client calls
 * `beforeGesture` before each primitive gesture and, if it intercepts the network, `acceptResponse`
 * for each asset response; everything else happens here.
 */
export class BrowserReplay<Element> implements Adapters.ReplayCapture {
  private readonly listeners: ((keyframe: Adapters.DomKeyframe) => void)[] = [];
  private readonly landmarkListeners: ((locator: Adapters.SerializedLocator, url: string) => void)[] = [];
  private readonly assetStore = new AssetStore();
  private readonly refetcher: AssetRefetcher;
  private readonly capturer: KeyframeCapturer<Element>;
  private readonly pendingResponses = new Set<Promise<void>>();
  private readonly servedStylesheets = new Set<string>();
  private readonly unreadableBlobs = new Set<string>();
  private readonly assetDeadlineMs: number;
  private openedOn: Adapters.DomKeyframe | undefined;

  constructor(
    private readonly scripting: PageScripting<Element>,
    options: BrowserReplayOptions = {},
  ) {
    this.assetDeadlineMs = options.assetDeadlineMs ?? ASSET_DEADLINE_MS;
    this.refetcher = new AssetRefetcher(this.assetStore, { ...(options.fetchAsset !== undefined ? { fetchAsset: options.fetchAsset } : {}), deadlineMs: this.assetDeadlineMs });
    this.capturer = new KeyframeCapturer(scripting, options.rrwebBundle ?? rrwebBundle);
  }

  onKeyframe(listener: (keyframe: Adapters.DomKeyframe) => void): void {
    this.listeners.push(listener);
  }

  onLandmark(listener: (locator: Adapters.SerializedLocator, url: string) => void): void {
    this.landmarkListeners.push(listener);
  }

  /** A target the scenario waited for, shown on the page at `url`: the sign the page was ready. */
  landmark(locator: Adapters.SerializedLocator, url: string): void {
    for (const listener of this.landmarkListeners) listener(locator, url);
  }

  async beforeGesture(gesture: GestureAbout<Element>): Promise<void> {
    const keyframe = await this.capturer.beforeGesture(gesture);
    if (keyframe === undefined) return;
    await this.keepPageBlobs(keyframe);
    const stored = this.withStylesheetsStored(keyframe);
    for (const listener of this.listeners) listener(stored);
  }

  async beforeMessageReceived(eventName: string, channel?: string): Promise<void> {
    await this.beforeGesture({ verb: 'receive', value: eventName, ...(channel !== undefined ? { channel } : {}) });
  }

  /** Captures the page the browser has just opened on, once: the app's default page. */
  async captureStartingPage(): Promise<void> {
    const keyframe = await this.capturer.outcome();
    if (keyframe === undefined) return;
    await this.keepPageBlobs(keyframe);
    this.openedOn = this.withStylesheetsStored(keyframe);
  }

  noteContainers(selectors: readonly string[]): void {
    this.capturer.noteContainers(selectors);
  }

  noteTargets(selectors: readonly string[]): void {
    this.capturer.noteTargets(selectors);
  }

  noteScopes(selectors: readonly string[]): void {
    this.capturer.noteScopes(selectors);
  }

  startingPage(): Adapters.DomKeyframe | undefined {
    return this.openedOn;
  }

  async captureOutcome(highlights?: readonly Adapters.OutcomeHighlight[]): Promise<Adapters.DomKeyframe | undefined> {
    const keyframe = await this.capturer.outcome(highlights);
    if (keyframe === undefined) return undefined;
    await this.keepPageBlobs(keyframe);
    return this.withStylesheetsStored(keyframe);
  }

  /**
   * An asset response seen by a tool that intercepts the network — the faithful source. Its body
   * arrives asynchronously; `assets()` waits for it. A stylesheet is followed to the fonts and images
   * it declares, which the page may not have requested yet.
   */
  acceptResponse(url: string, contentType: string, body: Promise<Uint8Array>): void {
    this.reached(url);
    // Known at once, before the body arrives: the next keyframe already links to it.
    if (contentType.includes('text/css')) this.servedStylesheets.add(url);
    // A body can stay pending forever — a response cut short by the next navigation.
    const reading = withinDeadline(body, this.assetDeadlineMs)
      .then((bytes) => {
        this.assetStore.add(url, contentType, bytes);
        if (contentType.includes('text/css')) {
          this.refetcher.collect(stylesheetUrlsOf(new TextDecoder().decode(bytes), url));
        }
      })
      .catch(() => undefined)
      .finally(() => this.pendingResponses.delete(reading));
    this.pendingResponses.add(reading);
  }

  reached(url: string): void {
    this.refetcher.reached(url);
  }

  async assets(): Promise<Adapters.ReplayAssets> {
    while (this.pendingResponses.size > 0) await Promise.allSettled([...this.pendingResponses]);
    await this.refetcher.settled();
    return this.assetStore.snapshot([...this.refetcher.failures(), ...this.unreadableBlobs]);
  }

  // Read right after the capture, while the page that made them still holds them.
  private async keepPageBlobs(keyframe: Adapters.DomKeyframe): Promise<void> {
    const unread = blobUrlsOf(keyframe.snapshot, keyframe.url).filter((url) => !this.assetStore.has(url) && !this.unreadableBlobs.has(url));
    if (unread.length === 0) return;
    for (const [url, blob] of await readPageBlobs(this.scripting, unread)) {
      if (blob === undefined) this.unreadableBlobs.add(url);
      else this.assetStore.add(url, blob.contentType, blob.bytes);
    }
  }

  /**
   * Collects what the keyframe needs to render, then keeps its stylesheets in the store: the frame
   * that leaves carries references, not the same sheets again. Collection comes first — the fonts
   * and images a sheet points to are only visible in its text.
   */
  private withStylesheetsStored(keyframe: Adapters.DomKeyframe): Adapters.DomKeyframe {
    this.reached(keyframe.url);
    this.refetcher.collect(assetUrlsOf(keyframe.snapshot, keyframe.url));
    const linked = linkServedStylesheets(keyframe.snapshot, keyframe.url, (url) => this.servedStylesheets.has(url));
    const snapshot = extractStylesheets(linked, keyframe.url, (cssText) =>
      this.assetStore.addContent('text/css', new TextEncoder().encode(cssText)),
    );
    return { ...keyframe, snapshot };
  }
}
