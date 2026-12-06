import type { CatalogText } from '../../../../../../support/view-text';

export interface HomeDetailsView {
  readonly scenarios: DetailFigure;
  readonly useCases: DetailFigure;
  readonly features: DetailFigure;
  readonly passed: DetailFigure | null;
  readonly executions: DetailFigure | null;
  readonly nominal: NominalFigure | null;
  /** Its definition and bars are those of the quality's explanation. */
  readonly quality: { readonly percent: number } | null;
}

export interface DetailFigure {
  readonly value: string;
  readonly label: CatalogText;
}

export interface NominalFigure {
  readonly nominalScenarios: number;
  readonly totalScenarios: number;
  readonly label: CatalogText;
  readonly hint: readonly CatalogText[];
}
