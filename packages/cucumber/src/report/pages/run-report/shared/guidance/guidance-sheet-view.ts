import type { CatalogText, ViewText } from '../../../../../support/view-text';

/** What an element named by a sheet opens: a page of the front, a use case's sheet, a scenario through one of its ways. */
export type GuidanceTarget =
  | { readonly kind: 'page'; readonly route: string }
  | { readonly kind: 'useCase'; readonly name: string }
  | { readonly kind: 'scenario'; readonly key: string; readonly way: string };

/** An element the sheet shows by its image, where its name alone would not tell it from another. */
export interface GuidanceShot {
  readonly shot: unknown;
}

export interface GuidanceItem {
  readonly label: ViewText;
  readonly detail: ViewText | null;
  readonly opens: GuidanceTarget | null;
  readonly shots?: readonly GuidanceShot[];
}

/** Where a sheet leads past its items: a section of the home, or the destination of a way forward of the back. */
export type GuidanceDestination = { readonly kind: 'section'; readonly id: string } | { readonly kind: 'track'; readonly track: string } | { readonly kind: 'incomplete'; readonly problem: string };

/** A card of the home opened: why what it counts is a problem, then how to lift it, on the elements the run names. */
export interface GuidanceSheetView {
  readonly title: CatalogText;
  readonly explanation: CatalogText;
  readonly resolution: CatalogText;
  readonly items: readonly GuidanceItem[];
  readonly go: { readonly label: CatalogText; readonly to: GuidanceDestination } | null;
  /** The other reasons of the same way forward, each opening its own sheet. */
  readonly others?: readonly { readonly label: CatalogText; readonly sheet: string }[];
}

/** The texts of a card and of its sheet share one name: the front's check or the back's way forward it stands for. */
export function guidanceTextsOf(card: string): string {
  const shared: Readonly<Record<string, string>> = { broken: 'failingWays', unplayed: 'unprovenWays' };
  return shared[card] ?? card.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
}

export function guidanceText(card: string, part: 'unit' | 'sentence' | 'explanation' | 'resolution', params?: CatalogText['params']): CatalogText {
  const key = `guide.${guidanceTextsOf(card)}.${part}` as CatalogText['key'];
  return params === undefined ? { key } : { key, params };
}
