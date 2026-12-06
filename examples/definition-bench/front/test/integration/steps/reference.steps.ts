import { Then, throughout, within } from '@semantic-cucumber/cucumber';

import { DonePage } from '../semantics/pages/done.page';
import { LateShelfPage } from '../semantics/pages/late-shelf.page';
import { ShelfPage } from '../semantics/pages/shelf.page';
import { benchStorage } from '../semantics/systems/bench.storage';

Then.Fact('the shelf lists {name:string}').appears(ShelfPage.items, within('5s'), (items, { name }) =>
  items.should.contain({ text: name }),
);

Then.Fact('a save is notified').appears(ShelfPage.toast, within('5s'));

Then.Fact('the welcome is gone').disappears(ShelfPage.banner, within('5s'));

Then.Fact('a new welcome is shown').appears(ShelfPage.banner, within('5s'));

Then.UI.RouteIs('the visit ends on the last page', DonePage, within('5s'));

Then.Fact('the browser keeps the choice {choice:string}').holdsIn(benchStorage.keys.choice, within('5s'), (stored, { choice }) =>
  stored.should.equal(choice),
);

Then.Fact('the shelf lists no lamp').not.appears(ShelfPage.items, throughout('2s'), (items) =>
  items.filter((item) => item.text === 'Lamp'),
);

Then.Fact('the late welcome is gone').disappears(LateShelfPage.banner, within('5s'));

Then.Fact('a new late welcome is shown').appears(LateShelfPage.banner, within('5s'));
