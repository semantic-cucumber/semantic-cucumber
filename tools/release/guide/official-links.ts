/** The addresses a reader of the published lib, extension and site is sent to: the only ones a link may use. */
export const OFFICIAL = {
  site: 'https://semantic-cucumber.dev',
  npm: 'https://www.npmjs.com/package/@semantic-cucumber/cucumber',
  repository: 'https://github.com/semantic-cucumber/semantic-cucumber',
  marketplace: 'https://marketplace.visualstudio.com/items?itemName=semantic-cucumber.semantic-cucumber-vscode',
  extensionRepository: 'https://github.com/semantic-cucumber/ide-plugins-vscode',
} as const;

export type OfficialLink = keyof typeof OFFICIAL;

/** What a published manifest of the lib says of where it lives. */
export const PACKAGE_HOMEPAGE = OFFICIAL.site;
export const PACKAGE_REPOSITORY = `git+${OFFICIAL.repository}.git`;
