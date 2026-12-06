import { describe, expect, it } from 'vitest';
import { manifestFaults, textFaults } from './links';
import { OFFICIAL, PACKAGE_HOMEPAGE, PACKAGE_REPOSITORY } from './official-links';

describe('the links of a published text', () => {
  it('asks for each official link the text must carry', () => {
    expect(textFaults({ file: 'README.md', text: `See ${OFFICIAL.site}/docs.`, requires: ['site', 'npm'] })).toEqual([`README.md: no link to npm (${OFFICIAL.npm})`]);
  });

  it('flags an address of ours that is not an official one, a page of the site or a tutorial repository being one', () => {
    const text = [
      `${OFFICIAL.site}/tutorials/test-a-front`,
      `${OFFICIAL.npm}`,
      'https://github.com/semantic-cucumber/semantic-cucumber-test-a-front',
      'https://npm.pkg.github.com/@semantic-cucumber/cucumber',
      'https://github.com/semantic-cucumber/story-story-book',
    ].join('\n');

    expect(textFaults({ file: 'README.md', text, requires: [] })).toEqual([
      'README.md: https://npm.pkg.github.com/@semantic-cucumber/cucumber is none of the official addresses',
      'README.md: https://github.com/semantic-cucumber/story-story-book is none of the official addresses',
    ]);
  });

  it('leaves alone the addresses of other projects', () => {
    expect(textFaults({ file: 'README.md', text: 'https://playwright.dev and https://wiremock.org.', requires: [] })).toEqual([]);
  });
});

describe('the links of a published manifest', () => {
  it('has the site as homepage, the public repository, and npm as registry, publicly', () => {
    expect(manifestFaults({ file: 'p.json', homepage: PACKAGE_HOMEPAGE, repository: { url: PACKAGE_REPOSITORY }, publishConfig: { access: 'public' } })).toEqual([]);
  });

  it('says what is wrong with a manifest made for GitHub Packages', () => {
    expect(
      manifestFaults({ file: 'p.json', homepage: `${OFFICIAL.repository}#readme`, repository: { url: PACKAGE_REPOSITORY }, publishConfig: { registry: 'https://npm.pkg.github.com' } }),
    ).toEqual([
      `p.json: homepage is ${OFFICIAL.repository}#readme, expected ${PACKAGE_HOMEPAGE}`,
      'p.json: publishConfig.registry sends it to https://npm.pkg.github.com, not to npm',
      'p.json: publishConfig.access must be public, a scoped package is private by default',
    ]);
  });
});
