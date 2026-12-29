import type { ScenarioQuery, ScenarioSearchView } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { LinkMessage } from './link-messages';

type Facet = ScenarioSearchView['facets'][number];
type Result = ScenarioSearchView['results'][number];

export interface PresentedFacet extends Omit<Facet, 'values'> {
  readonly values: readonly (Facet['values'][number] & { readonly icon?: string })[];
}

export interface PresentedResult extends Omit<Result, 'scenario' | 'systems'> {
  readonly scenario: { readonly text: string; readonly link?: number };
  readonly systems: readonly { readonly icon: string; readonly title: string }[];
}

export interface PresentedSearch extends Omit<ScenarioSearchView, 'results' | 'facets' | 'run'> {
  readonly facets: readonly PresentedFacet[];
  readonly results: readonly PresentedResult[];
  readonly run?: { readonly title: string; readonly link: number };
}

export type SearchPageMessage = { readonly type: 'query'; readonly query: ScenarioQuery } | LinkMessage | { readonly type: 'restart' };

export type MessageToSearchPage = { readonly type: 'unserved'; readonly notices: readonly string[] } | { readonly type: 'search'; readonly search: PresentedSearch };

export interface ScenarioSearchTexts {
  readonly needsRun: string;
  readonly none: string;
  readonly removeFilter: string;
  readonly restart: string;
  readonly valueWithNone: string;
  readonly valueWithOne: string;
  readonly valueWithMany: string;
}
