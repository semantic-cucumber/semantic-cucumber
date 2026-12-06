/** What Node knows of a report's page, that the components' script reads at its start (13·3). */
export interface PageFacts {
  /** The language the run was rendered in: the page's own until the reader chooses another. */
  readonly runLocale: string;
  /** This service's links towards the others' reports, empty outside a multi-report render. */
  readonly crossLinks: readonly unknown[];
  /** Why a scenario may have no sequence, as read where the report was rendered; null when the render did not look. */
  readonly sequenceDiagnosis: unknown;
  /** Where a served page declares the sequence trace in the project's configuration; null in a file. */
  readonly sequenceDeclarationAddress: string | null;
  /** Where a served page reads the domains' tags; null in a file. */
  readonly domainTagsAddress: string | null;
}

export const PAGE_FACTS_ID = 'pageFacts';
export const CATALOGS_ID = 'catalogs';

export function pageFactsOf(facts: {
  readonly runLocale: string;
  readonly crossLinks?: readonly unknown[];
  readonly sequenceDiagnosis?: unknown;
  readonly sequenceDeclarationAddress?: string;
  readonly domainTagsAddress?: string;
}): PageFacts {
  return {
    runLocale: facts.runLocale,
    crossLinks: facts.crossLinks ?? [],
    sequenceDiagnosis: facts.sequenceDiagnosis ?? null,
    sequenceDeclarationAddress: facts.sequenceDeclarationAddress ?? null,
    domainTagsAddress: facts.domainTagsAddress ?? null,
  };
}

