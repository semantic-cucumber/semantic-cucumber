import { Given, once, Then, within } from '@semantic-cucumber/cucumber';
import { HomePage } from '../semantics/pages/home.page';
import { tabStorage } from '../semantics/storage';

const skuOf = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

Given.Fact('the visitor viewed {name:string} earlier in this tab').applyIn(tabStorage, (tab, { name }) =>
  tab.keys.recentlyViewed.write([{ sku: skuOf(name), name }]),
);

Then.Fact('the home page recalls {name:string} among the recently viewed').shown(HomePage.recentlyViewed, within('5s'), (viewed, { name }) =>
  viewed.should.contain({ name }),
);
Then.Fact('the home page recalls nothing recently viewed').shown(HomePage.recentlyViewed, once.shown(HomePage.hero), (viewed) => viewed.should.beEmpty());
Then.Fact('the tab remembers {sku:string} was viewed').changedIn(tabStorage.keys.recentlyViewed, within('5s'), (viewed, { sku }) =>
  viewed.should.contain({ sku }),
);
