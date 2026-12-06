import { describe, expect, it } from 'vitest';
import { isTextFile, piecewiseLinks, replacedLinks, replacementPlan } from './link-replacement';

const repository = 'https://github.com/demo-shop/storefront';
const moved = 'https://github.com/demo-shop-org/storefront';

describe('an official address replaced in a text', () => {
  it('replaces the address and the pages under it', () => {
    const text = `[repo](${repository}) and [issues](${repository}/issues).`;

    expect(replacedLinks(text, repository, moved)).toEqual({ text: `[repo](${moved}) and [issues](${moved}/issues).`, count: 2 });
  });

  it('replaces the forms a manifest or a clone command writes: git+, .git, http, www', () => {
    const text = [`git+${repository}.git`, `git clone ${repository}.git`, 'http://github.com/demo-shop/storefront', 'https://www.github.com/demo-shop/storefront'].join('\n');

    expect(replacedLinks(text, repository, moved).text).toBe([`git+${moved}.git`, `git clone ${moved}.git`, moved, moved].join('\n'));
  });

  it('replaces a mention written without its protocol, and keeps it without', () => {
    expect(replacedLinks('on github.com/demo-shop/storefront, branch main', repository, moved).text).toBe('on github.com/demo-shop-org/storefront, branch main');
  });

  it('replaces the SSH form of a GitHub repository', () => {
    expect(replacedLinks('git@github.com:demo-shop/storefront.git', repository, moved).text).toBe('git@github.com:demo-shop-org/storefront.git');
  });

  it('leaves an address that only begins like the official one', () => {
    const text = `${repository}-legacy.git and https://www.npmjs.com/package/@demo-shop/orders-extra`;

    expect(replacedLinks(text, repository, moved)).toEqual({ text, count: 0 });
    expect(replacedLinks(text, 'https://www.npmjs.com/package/@demo-shop/orders', 'https://www.npmjs.com/package/@demo-shop/ordering').count).toBe(0);
  });
});

describe('an address that only contains the official one', () => {
  it('is left alone: a mail address on the domain, a longer domain', () => {
    const text = 'write to contact@demo-shop.dev, or see https://demo-shop.dev.example.com/page';

    expect(replacedLinks(text, 'https://demo-shop.dev', 'https://demo-shop.io')).toEqual({ text, count: 0 });
  });

  it('is still replaced at the end of a sentence', () => {
    expect(replacedLinks('See https://demo-shop.dev.', 'https://demo-shop.dev', 'https://demo-shop.io').text).toBe('See https://demo-shop.io.');
  });
});

describe('a link built from pieces', () => {
  it('is flagged when an address of ours is cut before its end and joined to something else', () => {
    const npmScope = 'https://www.npmjs.com/package/@semantic-cucumber/';
    const organization = 'https://github.com/semantic-cucumber/';
    const marketplaceItem = 'https://marketplace.visualstudio.com/items?itemName=';
    const text = [`const page = '${npmScope}' + name;`, `const repo = \`${organization}\${name}\`;`, `const item = "${marketplaceItem}" + id;`].join('\n');

    expect(piecewiseLinks(text)).toEqual([npmScope, organization, marketplaceItem]);
  });

  it('is not flagged when the whole official address comes first, the site as the base of its pages', () => {
    const text = ["const kb = 'https://semantic-cucumber.dev/docs';", "link('https://semantic-cucumber.dev' + path);", 'const other = `https://example.com/${path}`;'].join('\n');

    expect(piecewiseLinks(text)).toEqual([]);
  });
});

describe('the files a replacement reads', () => {
  it('reads texts and skips images, fonts, archives and copies of installed packages', () => {
    expect(['README.md', 'src/app/content/en.ts', 'assets/logo.png', 'fonts/inter.woff2', 'extension.vsix', '.yalc/@semantic-cucumber/cucumber/README.md', 'node_modules/x/index.js'].filter(isTextFile)).toEqual([
      'README.md',
      'src/app/content/en.ts',
    ]);
  });
});

describe('the plan of a replacement', () => {
  it('lists each file holding an address that changes, with its new text and how many links change', () => {
    const files = [
      { file: 'README.md', text: `${repository} and ${repository}/issues` },
      { file: 'docs/start.md', text: 'nothing of ours' },
      { file: 'logo.svg', text: `\u0000${repository}` },
    ];

    expect(replacementPlan(files, [{ from: repository, to: moved }])).toEqual([{ file: 'README.md', text: `${moved} and ${moved}/issues`, count: 2 }]);
  });
});
