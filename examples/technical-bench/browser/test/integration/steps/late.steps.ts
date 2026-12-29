import { once, Then, When, within } from '@semantic-cucumber/cucumber';

import { LatePage } from '../semantics/pages/late.page';
import { tabStorage } from '../semantics/systems/kept';
import { stampThePage } from '../semantics/use-cases';

When.ActorPerforms('{actor} stamps the late page', ({ actor }) => actor.performs(stampThePage));
When.ActorInteractsWithUI('{actor} opens the late page', ({ actor }) => actor.open(LatePage));

Then.Fact('the tab now keeps the stamp {stamp:string}').holdsIn(tabStorage.keys.stamp, within('5s'), (kept, { stamp }) => kept.should.equal(stamp));
Then.Fact('the page says it was seen').shown(LatePage.seen, within('5s'));
Then.Fact('the page says it is stamped').shown(LatePage.stamped, within('5s'), (shown) => shown.should.contain({ text: 'Stamped' }));
Then.Fact('the page tells no stamp error').not.shown(LatePage.stampError, once.shown(LatePage.stamped));
Then.Fact('the page warns of nothing once stamped').not.shown(LatePage.stampError, once.shown(LatePage.stamped));
