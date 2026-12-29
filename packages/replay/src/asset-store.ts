import { createHash } from 'node:crypto';
import type { Adapters } from '@semantic-cucumber/system/adapters';

/** The assets needed to replay offline, each content stored once whatever its URLs. */
export class AssetStore {
  private readonly hashByUrl = new Map<string, string>();
  private readonly contentByHash = new Map<string, { contentType: string; base64: string }>();

  add(url: string, contentType: string, bytes: Uint8Array): void {
    this.hashByUrl.set(url, this.addContent(contentType, bytes));
  }

  /** Stores a content no URL serves — a stylesheet inlined in the page — and returns its hash. */
  addContent(contentType: string, bytes: Uint8Array): string {
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (!this.contentByHash.has(hash)) {
      this.contentByHash.set(hash, { contentType, base64: Buffer.from(bytes).toString('base64') });
    }
    return hash;
  }

  has(url: string): boolean {
    return this.hashByUrl.has(url);
  }

  /** The stored assets; `unreachable` URLs that were never stored are reported missing. */
  snapshot(unreachable: Iterable<string> = []): Adapters.ReplayAssets {
    const missing = [...new Set(unreachable)].filter((url) => !this.hashByUrl.has(url)).sort();
    return {
      byUrl: Object.fromEntries(this.hashByUrl),
      contents: Object.fromEntries(this.contentByHash),
      missing,
    };
  }
}
