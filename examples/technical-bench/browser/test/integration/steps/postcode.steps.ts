import { Then, When, within } from '@semantic-cucumber/cucumber';

import { PostcodePage } from '../semantics/pages/postcode.page';
import { checkAPostcode } from '../semantics/use-cases';

When.ActorPerforms('{actor} checks the postcode {postcode:string}', ({ actor, postcode }) => actor.performs(checkAPostcode, { postcode }));

Then.Fact('the postcode is refused: {message:string}').shown(PostcodePage.postcode, within('5s'), (field, { message }) => field.should.beInvalid(message));
