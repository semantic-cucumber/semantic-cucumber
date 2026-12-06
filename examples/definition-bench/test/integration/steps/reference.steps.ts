import { immediately, Then, within } from '@semantic-cucumber/cucumber';

import { createItem } from '../semantics/domains/effects/use-cases';
import { benchEvents } from '../semantics/systems/bench-events';
import { benchDb } from '../semantics/systems/bench.db';
import { pricing } from '../semantics/systems/pricing';

Then.Fact('the item {id:string} named {name:string} is created').createdIn(benchDb.tables.items, (created, { id, name }) =>
  created.should.contain({ id, name }),
);

Then.Fact('{entry:string} is written in the journal').createdIn(benchDb.tables.journal, (created, { entry }) => created.should.contain({ entry }));

Then.Fact('the item {id:string} is now named {name:string}').updatedIn(benchDb.tables.items, (updated, { id, name }) =>
  updated.should.contain({ after: { id, name } }),
);

Then.Fact('the item {id:string} is deleted').removedFrom(benchDb.tables.items, (removed, { id }) => removed.should.contain({ id }));

Then.Fact('no item is created').not.createdIn(benchDb.tables.items, immediately());

Then.Fact('the items hold {id:string} named {name:string}').holdsIn(
  benchDb,
  (db, { id }) => db.tables.items.rows({ id }),
  (items, { id, name }) => items.should.contain({ id, name }),
);

Then.Fact('the items no longer hold {id:string}').holdsIn(
  benchDb,
  (db, { id }) => db.tables.items.rows({ id }),
  (items) => items.should.beEmpty(),
);

Then.Fact('the item {id:string} is announced').sent(benchEvents.topics.announcements, within('10s'), (published, { id }) =>
  published.should.contain({ id }),
);

Then.Fact('pricing is asked for a quote of {id:string}').requested(pricing.requestQuote, (calls, { id }) =>
  calls.should.contain({ body: { item: id } }),
);

Then.HttpStatus('the {operator} receives {status:int}');

Then.Result('the {operator} is given the item {id:string} named {name:string}').of(createItem, (result, { id, name }) =>
  result.should.match({ body: { id, name } }),
);
