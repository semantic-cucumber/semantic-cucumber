import type { Adapters } from '@semantic-cucumber/system/adapters';
import { mapAssetUrls, mapCssUrls, SharedNodeTable, stylesheetReferencesOf, type SharedNode } from '@semantic-cucumber/replay/internal';
import type { ReplayKeyframe } from './execution';

/** How a projected snapshot points at a stored asset; the report page swaps it for the content. */
const ASSET_REFERENCE = 'replay-asset:';

/**
 * A keyframe as the report draws it: its snapshot points at stored assets, never at the app, and is
 * held in the run's node table — the page restores it from there.
 */
export type ReplayFrame = ReplayKeyframe;

export interface ReplayView {
  readonly frames: readonly ReplayFrame[];
  /** URLs this scenario's frames reference but the run could not store — shown, never hidden. */
  readonly missing: readonly string[];
}

/** A stored asset as the report embeds it. A stylesheet stays text, its own references rewritten. */
export type ReplayAssetContent =
  | { readonly contentType: string; readonly base64: string }
  | { readonly contentType: string; readonly css: string };

/**
 * Prepares the replay of a run for the report: each scenario's snapshots are
 * pointed at the run's asset store, and only the assets some frame uses are kept — once each,
 * whatever the number of frames that show them.
 */
export class ReplayProjector {
  private readonly used = new Set<string>();
  private readonly sharedNodes = new SharedNodeTable();

  constructor(private readonly assets: Adapters.ReplayAssets | undefined) {}

  view(keyframes: readonly ReplayKeyframe[]): ReplayView {
    const missing = new Set<string>();
    const frames = keyframes.map((keyframe) => {
      for (const hash of stylesheetReferencesOf(keyframe.snapshot)) {
        if (this.assets?.contents[hash] === undefined) missing.add(`inline-stylesheet:${hash.slice(0, 12)}`);
        else this.used.add(hash);
      }
      return this.sharedNodes.share({
        ...keyframe,
        snapshot: mapAssetUrls(keyframe.snapshot, keyframe.url, (url) => {
          const reference = this.referenceTo(url);
          if (reference === undefined) missing.add(url);
          return reference;
        }),
      });
    });
    return { frames, missing: [...missing].sort() };
  }

  /** The DOM subtrees of every frame viewed, each once, by hash. */
  nodeTable(): Readonly<Record<string, SharedNode>> {
    return this.sharedNodes.nodes();
  }

  /** The used assets by hash, stylesheets included with the fonts and images they point to. */
  assetTable(): Readonly<Record<string, ReplayAssetContent>> {
    const table: Record<string, ReplayAssetContent> = {};
    const pending = [...this.used];
    while (pending.length > 0) {
      const hash = pending.pop()!;
      if (table[hash] !== undefined) continue;
      const content = this.assets?.contents[hash];
      if (content === undefined) continue;
      if (!content.contentType.includes('text/css')) {
        table[hash] = { contentType: content.contentType, base64: content.base64 };
        continue;
      }
      const css = mapCssUrls(Buffer.from(content.base64, 'base64').toString('utf8'), this.urlOf(hash), (url) => {
        const reference = this.referenceTo(url);
        if (reference !== undefined) pending.push(reference.slice(ASSET_REFERENCE.length));
        return reference;
      });
      table[hash] = { contentType: content.contentType, css };
    }
    return table;
  }

  private referenceTo(url: string): string | undefined {
    const hash = this.assets?.byUrl[url];
    if (hash === undefined) return undefined;
    this.used.add(hash);
    return `${ASSET_REFERENCE}${hash}`;
  }

  // A stylesheet's relative references resolve against where it was served from; an inlined one has
  // no address, its references were made absolute when it was stored.
  private urlOf(hash: string): string | undefined {
    return Object.entries(this.assets?.byUrl ?? {}).find(([, candidate]) => candidate === hash)?.[0];
  }
}
