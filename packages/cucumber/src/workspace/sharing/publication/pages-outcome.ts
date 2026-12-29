/** What a publication did of the report's pages; `first-`, when this one made or changed the choice. */
export type PagesOutcome = 'first-published' | 'published' | 'first-declined' | 'declined' | 'undecided';

export interface RepositoryPages {
  readonly outcome: PagesOutcome;
  /** Pages of an earlier publication stay in the repository, no longer kept up to date. */
  readonly left: boolean;
  /** Whether a pipeline the library knows puts them online. */
  readonly served: boolean;
}

/** What to tell the person who published, in this order. */
export type PagesNotice = 'warning' | 'unserved' | 'undecided' | 'declined' | 'left';

export function publishesPages(outcome: PagesOutcome): boolean {
  return outcome === 'published' || outcome === 'first-published';
}

export function pagesNoticesOf({ outcome, left, served }: RepositoryPages): PagesNotice[] {
  return [
    ...(outcome === 'first-published' ? (['warning'] as const) : []),
    ...(outcome === 'first-published' && !served ? (['unserved'] as const) : []),
    ...(outcome === 'undecided' ? (['undecided'] as const) : []),
    ...(outcome === 'first-declined' ? (['declined'] as const) : []),
    ...(left ? (['left'] as const) : []),
  ];
}
