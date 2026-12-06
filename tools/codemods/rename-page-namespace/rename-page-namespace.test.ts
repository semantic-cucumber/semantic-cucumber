import { describe, expect, it } from 'vitest';
import { renamePageNamespace } from './rename-page-namespace';

const renamed = (source: string) => renamePageNamespace(source).content;

describe('renamePageNamespace', () => {
  it('writes a page, its components and its locators under UI', () => {
    expect(
      renamed(`export const CartPage = Pages.page({
  route: '/cart',
  scope: By.css('main'),
  elements: {
    checkOut: Dom.button('Check out'),
    total: Dom.element(By.testId('cart-total')),
  },
});
export const Shell = Pages.layout({ scope: Pages.wholeScreen, elements: {} });`),
    ).toBe(`export const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  elements: {
    checkOut: UI.components.button('Check out'),
    total: UI.components.element(UI.by.testId('cart-total')),
  },
});
export const Shell = UI.layout({ scope: UI.wholeScreen, elements: {} });`);
  });

  it('imports UI once in place of the three names, and keeps the others', () => {
    expect(renamed(`import { By, Dom, PageRole, Pages } from '@semantic-cucumber/cucumber';`)).toBe(`import { PageRole, UI } from '@semantic-cucumber/cucumber';`);
    expect(renamed(`import { Then, By, When } from '@semantic-cucumber/cucumber';`)).toBe(`import { Then, UI, When } from '@semantic-cucumber/cucumber';`);
    expect(renamed(`import { Dom } from "@semantic-cucumber/cucumber";`)).toBe(`import { UI } from "@semantic-cucumber/cucumber";`);
  });

  it('leaves to a person a file that takes one of the three names from another module', () => {
    const own = `import { By, Dom } from '../../src/runtime/front/pages';\nconst close = Dom.button(By.css('.close'));`;
    expect(renamePageNamespace(own)).toEqual({ content: own, renamed: 0, manual: true });
    expect(renamePageNamespace(`import { By } from '@semantic-cucumber/cucumber';`).manual).toBe(false);
  });

  it('leaves to a person a file that takes one of the three names under a name of its own', () => {
    const aliased = `import { By as B, Dom } from '@semantic-cucumber/cucumber';\nconst close = Dom.button(B.css('.close'));`;
    expect(renamePageNamespace(aliased)).toEqual({ content: aliased, renamed: 0, manual: true });
  });

  it('imports UI once when two imports of the library held the three names', () => {
    expect(renamed(`import { By } from '@semantic-cucumber/cucumber';\nimport { Dom, Then } from '@semantic-cucumber/cucumber';\nimport { Pages } from '@semantic-cucumber/cucumber';\nconst a = 1;`)).toBe(
      `import { UI } from '@semantic-cucumber/cucumber';\nimport { Then } from '@semantic-cucumber/cucumber';\nconst a = 1;`,
    );
  });

  it('renames a locator a step reaches for, and one quoted in a source', () => {
    expect(renamed(`customer.click(By.css('.promo'));\nconst source = \`promo: By.testId('promo'), close: Dom.button('Close')\`;`)).toBe(
      `customer.click(UI.by.css('.promo'));\nconst source = \`promo: UI.by.testId('promo'), close: UI.components.button('Close')\`;`,
    );
  });

  it('renames a name that follows a line break written in a string', () => {
    expect(renamed(String.raw`const source = "elements: {\nBy.css('a'),\n\tDom.link('b') }";`)).toBe(String.raw`const source = "elements: {\nUI.by.css('a'),\n\tUI.components.link('b') }";`);
  });

  it('renames a locator spread into an object', () => {
    expect(renamed(`scope: { ...By.css('main'), within: By.css('#app') }`)).toBe(`scope: { ...UI.by.css('main'), within: UI.by.css('#app') }`);
  });

  it('leaves alone what only looks alike', () => {
    const untouched = `const tab = 'Pages';\nGitLab Pages. A sentence ends with Dom. And By. Then.UI.RouteIs('…');\nUI.by.css('x'); UI.components.list(rows); standBy.css; MyPages.page(); Pages.count;`;
    expect(renamed(untouched)).toBe(untouched);
  });

  it('counts what it renamed', () => {
    expect(renamePageNamespace(`Pages.page({ scope: By.css('main'), elements: { a: Dom.link('A') } })`).renamed).toBe(3);
    expect(renamePageNamespace(`Then.Fact('a').shown(CartPage.total);`).renamed).toBe(0);
  });
});
