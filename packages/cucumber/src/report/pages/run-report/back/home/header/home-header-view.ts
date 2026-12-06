import type { CatalogText } from '../../../../../../support/view-text';

export type Tier = 'low' | 'mid' | 'high';

export interface HomeHeaderView {
  readonly title: HomeTitle | null;
  readonly stacksBanner: StacksBanner | null;
  readonly gauges: readonly HomeGauge[];
}

export interface HomeTitle {
  readonly project: string;
  readonly scope: readonly CatalogText[];
}

export interface StacksBanner {
  readonly migrating: boolean;
  readonly title: CatalogText;
  readonly stacks: readonly (CatalogText | string)[];
  readonly divergent: CatalogText | null;
}

export type HomeGauge = CasesGauge | RoutesGauge | SemanticGauge | LastRunGauge | QualityGauge;

export interface CasesGauge {
  readonly kind: 'cases';
  readonly percent: number;
  readonly tier: Tier;
  readonly fraction: CatalogText;
  readonly gap: readonly CatalogText[];
}

export interface RoutesGauge {
  readonly kind: 'routes';
  readonly percent: number;
  readonly tier: Tier;
  readonly fraction: CatalogText;
  readonly gap: readonly CatalogText[];
}

export interface SemanticGauge {
  readonly kind: 'semantic';
  readonly semantic: number;
  readonly total: number;
  readonly barPercent: number;
  readonly tier: Tier;
  readonly incomplete: CatalogText;
}

export interface LastRunGauge {
  readonly kind: 'lastRun';
  readonly run: LastRun | null;
}

export interface LastRun {
  readonly passed: number;
  readonly total: number;
  /** Formatted by the page, in the reader's time zone. */
  readonly endedAt: number | null;
  /** How many stacks the run played on, when more than one: the tile then counts over all of them. */
  readonly stacks?: number;
  /** A scenario failed: the tile says it in red, its value and its failures alike. */
  readonly failing: boolean;
  readonly statuses: readonly LastRunStatus[];
  /** Where the tile leads: the matrix over several stacks, the failures on one; none when nothing failed there. */
  readonly opens: LastRunLink | null;
}

export interface LastRunLink {
  readonly href: string;
  /** What the tile says of where it leads; the matrix needs no word, its tile already names the stacks. */
  readonly go: CatalogText | null;
}

export interface LastRunStatus {
  readonly said: CatalogText;
  readonly failure: boolean;
}

export interface QualityGauge {
  readonly kind: 'quality';
  readonly percent: number;
  readonly tier: Tier;
}
