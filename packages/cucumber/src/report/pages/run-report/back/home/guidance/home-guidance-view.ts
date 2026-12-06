import type { TrackKind } from './home-tracks';
import type { ReportSource } from './missing-sources';
import type { CatalogText } from '../../../../../../support/view-text';

export interface HomeBlindView {
  readonly head: CatalogText;
  readonly shown: readonly BlindSource[];
  readonly folded: readonly BlindSource[];
  readonly more: CatalogText | null;
}

export interface BlindSource {
  readonly source: ReportSource;
  readonly what: CatalogText;
  readonly effect: CatalogText;
  readonly fix: CatalogText;
}

export interface HomeTracksView {
  readonly count: CatalogText | null;
  /** Said when no way forward is left; without a run, the test gaps were not looked for and none is said. */
  readonly none: { readonly text: CatalogText; readonly measured: boolean } | null;
  readonly shown: readonly TrackCard[];
  readonly folded: readonly TrackCard[];
  readonly more: CatalogText | null;
}

export interface TrackCard {
  readonly kind: TrackKind;
  readonly n: number;
  readonly defect: boolean;
  readonly verb: CatalogText;
  readonly unit: CatalogText;
  readonly sentence: CatalogText;
  readonly note: CatalogText | null;
  /** The sheet it opens: that of its main reason when the way forward has several. */
  readonly sheet: string;
  readonly others: readonly CatalogText[];
}
