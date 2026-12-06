/** The published documentation, where a message sends the reader to a case it cannot explain in a line. */
const DOCUMENTATION = 'https://semantic-cucumber.dev/docs';

export function documentationPage(path: string): string {
  return `${DOCUMENTATION}/${path}`;
}
