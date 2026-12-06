import type { Tier } from '../header/home-header-view';
import type { CatalogText } from '../../../../../../support/view-text';

export interface HomeDomainsView {
  readonly orphans: readonly string[];
  readonly rows: readonly DomainRow[];
  readonly flat: boolean;
}

export interface DomainRow {
  readonly domain: string;
  /** Null for a folder of features/ no use case is declared in. */
  readonly cases: { readonly text: CatalogText; readonly percent: number; readonly tier: Tier } | null;
  readonly routes: DomainRoutes;
  readonly matrix: DomainMatrix;
}

export type DomainRoutes =
  | { readonly state: 'none' }
  | { readonly state: 'unmeasured'; readonly hint: CatalogText }
  | { readonly state: 'noTag'; readonly hint: readonly (CatalogText | string)[]; readonly choices: readonly string[] }
  | { readonly state: 'tagWithoutRoute'; readonly hint: CatalogText | null; readonly note?: CatalogText }
  | { readonly state: 'measured'; readonly text: CatalogText; readonly full: boolean; readonly note?: CatalogText };

export type DomainMatrix = { readonly state: 'tables'; readonly tables: readonly CaseTable[] } | { readonly state: 'noUseCase'; readonly facts: readonly CatalogText[]; readonly remedies: readonly Remedy[] };

export interface CaseTable {
  readonly head: CatalogText;
  readonly columns: readonly CatalogText[];
  readonly rows: readonly { readonly name: string; readonly cells: readonly CaseCell[] }[];
}

export type CaseCell =
  | { readonly state: 'covered' | 'uncovered' }
  | { readonly state: 'notApplicable'; readonly hint: CatalogText | null }
  | { readonly state: 'notOwed'; readonly text: CatalogText | null; readonly hint: CatalogText }
  /** Owed and written, but no run proved it: no case to write, told as the sheet of the use case tells it. */
  | { readonly state: 'unproven'; readonly text: CatalogText; readonly hint: CatalogText };

export interface Remedy {
  readonly text: CatalogText;
  readonly link: { readonly kind: 'domainRule' | 'example'; readonly label: CatalogText };
}
