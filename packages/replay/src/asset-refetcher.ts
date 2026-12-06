import type { AssetStore } from './asset-store';
import { stylesheetUrlsOf } from './asset-urls';
import { withinDeadline } from './deadline';

/** How long one asset may take to arrive before it is reported missing. */
export const ASSET_DEADLINE_MS = 10_000;

export interface FetchedAsset {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

/** Downloads one asset, or `undefined` when it cannot be obtained. */
export type FetchAsset = (url: string) => Promise<FetchedAsset | undefined>;

/**
 * The tool-independent asset source: re-download from Node, while the app still runs, the URLs the
 * snapshots reference. Node is not bound by the page's CORS, so a cross-origin stylesheet is readable
 * here and its fonts are followed in turn. A tool that intercepts responses can feed the store
 * directly — more faithful (cookies, dynamic responses) — and those URLs are then skipped.
 */
export class AssetRefetcher {
  private readonly requested = new Set<string>();
  private readonly unreachable = new Set<string>();
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly store: AssetStore,
    private readonly fetchAsset: FetchAsset = fetchOverHttp,
    private readonly deadlineMs: number = ASSET_DEADLINE_MS,
  ) {}

  collect(urls: Iterable<string>): void {
    for (const url of urls) {
      if (this.requested.has(url) || this.store.has(url)) continue;
      this.requested.add(url);
      const download = this.download(url).finally(() => this.pending.delete(download));
      this.pending.add(download);
    }
  }

  /** Resolves once every download, including those a stylesheet triggered, has settled. */
  async settled(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  /** The URLs that could not be downloaded. */
  failures(): readonly string[] {
    return [...this.unreachable];
  }

  private async download(url: string): Promise<void> {
    const asset = await withinDeadline(this.fetchAsset(url), this.deadlineMs).catch(() => undefined);
    if (asset === undefined) {
      this.unreachable.add(url);
      return;
    }
    this.store.add(url, asset.contentType, asset.bytes);
    if (asset.contentType.includes('text/css')) {
      this.collect(stylesheetUrlsOf(new TextDecoder().decode(asset.bytes), url));
    }
  }
}

async function fetchOverHttp(url: string): Promise<FetchedAsset | undefined> {
  const response = await fetch(url);
  if (!response.ok) return undefined;
  return {
    contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
}
