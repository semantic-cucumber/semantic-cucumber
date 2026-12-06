import { Then, When, within } from '@semantic-cucumber/cucumber';

import { LatePage } from '../semantics/pages/late.page';
import { tabStorage } from '../semantics/systems/kept';
import { stampThePage } from '../semantics/use-cases';

When.ActorPerforms('{actor} stamps the late page', ({ actor }) => actor.performs(stampThePage));

Then.Fact('the tab now keeps the stamp {stamp:string}').holdsIn(tabStorage.keys.stamp, within('5s'), (kept, { stamp }) => kept.should.equal(stamp));
Then.Fact('the page says it is stamped').shown(LatePage.stamped, within('5s'), (shown) => shown.should.contain({ text: 'Stamped' }));
