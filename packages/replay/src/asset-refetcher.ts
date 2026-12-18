import type { AssetStore } from './asset-store';
import { stylesheetUrlsOf } from './asset-urls';
import { withinDeadline } from './deadline';
import { fetchAssetOverHttp, type FetchAsset, type FetchedAsset } from './http-asset-fetch';
import { ReachedOrigins } from './reached-origins';

export type { FetchAsset, FetchedAsset } from './http-asset-fetch';

/** How long one asset may take to arrive before it is reported missing. */
export const ASSET_DEADLINE_MS = 10_000;

export interface RefetchLimits {
  readonly maxBytes: number;
  /** For the whole capture, a run in one process: past it, each resource is reported missing. */
  readonly maxAssets: number;
}

// Far above any stylesheet, font or image of a real page: only a page that cites without end reaches them.
export const REFETCH_LIMITS: RefetchLimits = { maxBytes: 5 * 1024 * 1024, maxAssets: 500 };

export interface RefetchOptions {
  /** Replaces the HTTP download — for tests, or a tool with its own client. */
  readonly fetchAsset?: FetchAsset;
  readonly deadlineMs?: number;
  readonly limits?: RefetchLimits;
}

/**
 * The tool-independent asset source: re-download from Node, while the app still runs, the URLs the
 * snapshots reference. Node is not bound by the page's CORS, so a cross-origin stylesheet is readable
 * here and its fonts are followed in turn. A tool that intercepts responses can feed the store
 * directly — more faithful (cookies, dynamic responses) — and those URLs are then skipped. Only the origins the
 * browser itself reached are downloaded from.
 */
export class AssetRefetcher {
  private readonly requested = new Set<string>();
  private readonly unreachable = new Set<string>();
  private readonly pending = new Set<Promise<void>>();
  private readonly reachedOrigins = new ReachedOrigins();
  private readonly fetchAsset: FetchAsset;
  private readonly deadlineMs: number;
  private readonly limits: RefetchLimits;

  constructor(
    private readonly store: AssetStore,
    options: RefetchOptions = {},
  ) {
    this.deadlineMs = options.deadlineMs ?? ASSET_DEADLINE_MS;
    this.limits = options.limits ?? REFETCH_LIMITS;
    this.fetchAsset = options.fetchAsset ?? ((url) => fetchAssetOverHttp(url, { mayFollow: (target) => this.reachedOrigins.admits(target), maxBytes: this.limits.maxBytes }));
  }

  /** An address the browser itself reached: what its origin serves may be downloaded. */
  reached(url: string): void {
    const released = this.reachedOrigins.reach(url);
    for (const resource of released) this.requested.delete(resource);
    this.collect(released);
  }

  collect(urls: Iterable<string>): void {
    for (const url of urls) {
      if (this.requested.has(url) || this.store.has(url)) continue;
      if (!this.reachedOrigins.admits(url)) {
        this.reachedOrigins.awaitOriginOf(url, url);
        continue;
      }
      this.requested.add(url);
      if (this.requested.size > this.limits.maxAssets) {
        this.unreachable.add(url);
        continue;
      }
      const download = this.download(url).finally(() => this.pending.delete(download));
      this.pending.add(download);
    }
  }

  /** Resolves once every download, including those a stylesheet triggered, has settled. */
  async settled(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  /** The URLs that could not be downloaded, those waiting for an origin the browser never reached included. */
  failures(): readonly string[] {
    return [...this.unreachable, ...this.reachedOrigins.stillWaiting()];
  }

  private async download(url: string): Promise<void> {
    const outcome = await withinDeadline(this.fetchAsset(url), this.deadlineMs).catch(() => undefined);
    if (outcome !== undefined && 'awaitsOriginOf' in outcome) {
      this.reachedOrigins.awaitOriginOf(outcome.awaitsOriginOf, url);
      return;
    }
    if (outcome === undefined || this.isTooLarge(outcome)) {
      this.unreachable.add(url);
      return;
    }
    this.store.add(url, outcome.contentType, outcome.bytes);
    if (outcome.contentType.includes('text/css')) {
      this.collect(stylesheetUrlsOf(new TextDecoder().decode(outcome.bytes), url));
    }
  }

  // A tool's own download may bring more than the HTTP one reads.
  private isTooLarge(asset: FetchedAsset): boolean {
    return asset.bytes.length > this.limits.maxBytes;
  }
}
