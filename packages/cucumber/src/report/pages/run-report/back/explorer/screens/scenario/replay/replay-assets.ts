import { restoreSnapshot } from '@semantic-cucumber/replay/snapshot-restore';

/** An asset a run captured: a stylesheet kept as text, or any other file kept in base64. */
export type CapturedAsset = { readonly css: string } | { readonly contentType: string; readonly base64: string };

/** What a run keeps of its replays beside the frames: the assets they point at, and the snapshot nodes they share. */
export interface ReplayStore {
  readonly replayAssets?: Readonly<Record<string, CapturedAsset>>;
  readonly replayNodes?: Readonly<Record<string, unknown>>;
}

/** A frame of a replay as its snapshot reads: none for a navigation not yet arrived, shared nodes, or a whole older tree. */
export interface SnapshotFrame {
  readonly snapshot: { readonly shared?: unknown } | null;
}

/**
 * The page of a frame, ready for the rebuild: its root taken back from the run's node table, each asset it names a data
 * URI computed once, each stylesheet it names its text again. The page replays with the app stopped.
 */
export function replayDocumentsOf(store: ReplayStore | null | undefined): {
  readonly documentOf: (frame: SnapshotFrame) => unknown;
  readonly snapshotOf: (frame: SnapshotFrame) => unknown;
} {
  const assets = store?.replayAssets ?? {};
  const nodes = store?.replayNodes ?? {};
  const uris = new Map<string, string>();
  const assetUri = (hash: string): string => {
    const known = uris.get(hash);
    if (known !== undefined) return known;
    uris.set(hash, '');
    const asset = assets[hash];
    if (asset)
      uris.set(
        hash,
        'css' in asset ? `data:text/css;charset=utf-8,${encodeURIComponent(resolveAssets(asset.css))}` : `data:${asset.contentType};base64,${asset.base64}`,
      );
    return uris.get(hash)!;
  };
  const resolveAssets = (text: string): string => text.replace(/replay-asset:([A-Za-z0-9]+)/g, (_, hash: string) => assetUri(hash));
  const inlineStylesheets = (json: string): string =>
    json.replace(/"replay-css:([A-Za-z0-9]+)"/g, (_, hash: string) => {
      const asset = assets[hash];
      return JSON.stringify(asset && 'css' in asset ? asset.css : '');
    });
  const snapshotOf = (frame: SnapshotFrame): unknown =>
    frame.snapshot && typeof frame.snapshot.shared === 'string' ? restoreSnapshot(frame.snapshot.shared, nodes as never) : frame.snapshot;
  return { snapshotOf, documentOf: (frame) => JSON.parse(resolveAssets(inlineStylesheets(JSON.stringify(snapshotOf(frame))))) };
}
