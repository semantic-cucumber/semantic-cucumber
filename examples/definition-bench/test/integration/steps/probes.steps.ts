import { Then, When } from '@semantic-cucumber/cucumber';

import { benchDb } from '../semantics/systems/bench.db';
import { askForQuote, lookUpDocument, lookUpItem, reserveItem } from '../semantics/domains/effects/use-cases';

// The probes of the Givens: an act that reads what a Given poses, and the check of it, both written by hand.
When.ActorPerforms('the {operator} looks up the item {id:string}', ({ operator, id }) => operator.performs(lookUpItem, { id }));

Then.Result('the {operator} is shown the item {id:string} named {name:string}').of(lookUpItem, (result, { id, name }) =>
  result.should.match({ body: { id, name } }),
);

When.ActorPerforms('the {operator} looks up the document {id:string}', ({ operator, id }) => operator.performs(lookUpDocument, { id }));

Then.Result('the {operator} is shown the document {id:string} named {name:string}').of(lookUpDocument, (result, { id, name }) =>
  result.should.match({ body: { id, name } }),
);

Then.Result('the {operator} is quoted {price:int}').of(askForQuote, (result, { price }) => result.should.match({ body: { price } }));

Then.Result('the {operator} is given the reservation {reservation:int}').of(reserveItem, (result, { reservation }) =>
  result.should.match({ body: { reservation } }),
);

// The probe of the Whens: what the act left on the shelf, read from the database.
Then.Fact('the shelf holds the item {id:string} named {name:string}').holdsIn(
  benchDb.tables.items,
  (items) => items.rows(),
  (rows, { id, name }) => rows.should.contain({ id, name }),
);
