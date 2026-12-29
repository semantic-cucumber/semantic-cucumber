export const RIGHT_HEADER = 'x-semantic-cucumber-right';

/** In the storage of the browser, so one for each address: a server on another port gives its own. */
export const PAGE_KEY_NAME = 'semantic-cucumber.page-key';

/** What a server signs with the key of its pages. */
export function pageProofText(challenge: string): string {
  return `page-proof ${challenge}`;
}
