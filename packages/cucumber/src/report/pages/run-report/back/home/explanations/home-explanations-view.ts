import type { PlanePoint, ProjectCoverage } from './coverage-plane';
import type { Tier } from '../header/home-header-view';
import type { CatalogText } from '../../../../../../support/view-text';

export interface HomeExplanationsView {
  readonly cases: GaugeExplanation | null;
  readonly routes: GaugeExplanation | null;
  readonly semantic: SemanticExplanation | null;
  readonly quality: QualityExplanation | null;
  readonly plane: PlaneView | null;
}

export interface GaugeExplanation {
  readonly definition: readonly CatalogText[];
  /** Present when the plane is drawn under the definition. */
  readonly reading: CatalogText | null;
}

export interface SemanticExplanation {
  readonly definition: CatalogText;
  readonly toMigrate: CatalogText | null;
}

export interface QualityExplanation {
  readonly definition: readonly CatalogText[];
  readonly byDomain: readonly DomainQualityBar[];
}

export interface DomainQualityBar {
  readonly domain: string;
  readonly percent: number;
  readonly tier: Tier;
}

export interface PlaneView {
  readonly points: readonly PlaneViewPoint[];
  readonly project: ProjectCoverage & { readonly detail: PlaneDetail };
  readonly outside: readonly OutsideThePlane[];
  readonly routesOutsideDomains: CatalogText | null;
}

export interface PlaneViewPoint extends PlanePoint {
  readonly detail: PlaneDetail;
}

export interface PlaneDetail {
  readonly routes: CatalogText;
  readonly cases: CatalogText;
}

export interface OutsideThePlane {
  readonly reason: 'withoutUseCase' | 'withoutRoute' | 'withNeither';
  readonly domains: readonly string[];
}
