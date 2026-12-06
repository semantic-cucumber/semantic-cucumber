import type { BlindSource } from '../guidance/home-guidance-view';
import type { CatalogText } from '../../../../../../support/view-text';

export interface StackMatrixView {
  readonly sub: CatalogText;
  readonly stacks: readonly { readonly stack: string; readonly cases: CatalogText | null }[];
  readonly rows: readonly StackMatrixRow[];
}

export interface StackMatrixRow {
  readonly key: string;
  readonly name: string;
  readonly diverges: boolean;
  readonly cells: readonly { readonly stack: string; readonly status: 'passed' | 'failed' | 'other' | null }[];
}

export interface MigrationView {
  readonly title: CatalogText;
  readonly sub: CatalogText;
  readonly groups: readonly MigrationGroup[];
}

export interface MigrationGroup {
  readonly kind: 'regressions' | 'ready' | 'pending';
  readonly title: CatalogText;
  readonly scenarios: readonly { readonly key: string; readonly name: string }[];
}

/** `misnamedKeys`: the keys of domainTags that name no domain, said above the routes their tags left outside every domain. */
export type UncoveredView = { readonly state: 'unmeasured'; readonly blind: BlindSource } | { readonly state: 'none'; readonly misnamedKeys: readonly CatalogText[] } | UncoveredGroups;

export interface UncoveredGroups {
  readonly state: 'groups';
  readonly groups: readonly UncoveredGroup[];
  /** How many groups show before « see more », at most four: the others start folded. */
  readonly shownGroups: number;
  readonly more: CatalogText | null;
  readonly note: readonly CatalogText[];
  readonly misnamedKeys: readonly CatalogText[];
}

export interface UncoveredGroup {
  /** A tag is shown as the page writes labels; the other names are texts. */
  readonly name: CatalogText | { readonly tag: string };
  readonly routes: readonly { readonly method: string; readonly path: string; readonly called: boolean }[];
  readonly split: readonly CatalogText[];
}

export interface QuestionView {
  readonly wording: readonly (CatalogText | string)[];
  readonly kind: CatalogText;
  readonly detail: CatalogText | string;
}
