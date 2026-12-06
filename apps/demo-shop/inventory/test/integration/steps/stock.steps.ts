import { Given, immediately, Then, When, defineParameterType, within } from '@semantic-cucumber/cucumber';
import { readStock, releaseStock, reserveStock, restock } from '../semantics/domains/stock/use-cases';
import { stockEvents } from '../semantics/domains/stock/views/stock-events';
import { stockDb } from '../semantics/domains/stock/views/stock.db';

// A suite's own parameter type, used by effect phrases: matched before the scenario like Cucumber does.
defineParameterType({ name: 'sku', regexp: /[a-z]+(?:-[a-z]+)+/, transformer: (sku: string) => sku });

Given.Fact('the warehouse holds {units:int} unit(s) of {sku}').applyIn(stockDb, (stockDb, { units, sku }) =>
  stockDb.holds(sku, units),
);

Given.Fact('the warehouse holds no unit of {sku}, expected back on {day:string}').applyIn(stockDb, (stockDb, { sku, day }) =>
  stockDb.holds(sku, 0, day),
);

Given.ActorHasRoles('(an )(the ){actor} is allowed to reserve stock', ['reserve']);

Given.ActorSignedOut('(an )(the ){actor} presents no credentials');

When.ActorPerforms('(an )(the ){actor} reserves {quantity:int} {sku} for the order {orderId:string} of {customer:string}', 
  ({ actor: caller, quantity, sku, orderId, customer }) =>
    caller.performs(reserveStock, { orderId, customer, sku, quantity }),
);

When.ActorPerforms('(an )(the ){actor} releases {quantity:int} {sku} of the order {orderId:string}', 
  ({ actor: caller, quantity, sku, orderId }) => caller.performs(releaseStock, { orderId, sku, quantity }),
);

When.ActorPerforms('(the ){actor} reads the stock of {skus:string}', ({ actor, skus }) => actor.performs(readStock, { skus }));

When.ActorPerforms('(the ){actor} takes delivery of {quantity:int} {sku}', ({ actor, quantity, sku }) => actor.performs(restock, { restocked: { sku, quantity } }));

When.ActorPerforms('(the ){actor} announces {sku} back on {day:string}', ({ actor, sku, day }) => actor.performs(restock, { restocked: { sku, expectedBack: day } }));

Then.HttpStatus('(an )(the ){actor} receives {int}');

Then.Result('(the ){actor} is shown {units:int} unit(s) of {sku}').of(readStock, (result, { units, sku }) =>
  result.body.should.contain({ sku, available: units }),
);

Then.Result('(the ){actor} is shown {sku} expected back on {day:string}').of(readStock, (result, { sku, day }) =>
  result.body.should.contain({ sku, expectedBack: day }),
);

Then.Result('(the ){actor} is shown nothing of {sku}').of(readStock, (result, { sku }) =>
  result.body.where({ sku }).should.beEmpty(),
);

Then.Fact('the next delivery of {sku} is expected on {day:string}')
  .updatedIn(
    stockDb.tables.stock,
    (updated, { sku, day }) => updated.should.contain({ after: { sku, expected_back: day } }),
  );

Then.Fact('the stock of {sku} rises from {from:int} to {to:int}, no delivery expected any more')
  .updatedIn(
    stockDb.tables.stock,
    (updated, { sku, from, to }) =>
      updated.should.contain({ before: { sku, available: from }, after: { sku, available: to, expected_back: null } }),
  );

Then.Fact('inventory announces that {sku} is back in stock with {available:int} unit(s)')
  .sent(
    stockEvents.topics.inventory,
    within('10s'),
    (published, { sku, available }) => published.where({ type: 'StockReplenished', payload: { sku, available } }).should.haveCount(1),
  );

Then.Result('(an )(the ){actor} is told the stock is {outcome:string}').of(reserveStock, (result, { outcome }) =>
  result.body.should.match({ outcome }),
);

Then.Fact('the stock of {sku} drops from {from:int} to {to:int}')
  .updatedIn(
    stockDb.tables.stock,
    (updated, { sku, from, to }) =>
      updated.should.contain({ before: { sku, available: from }, after: { sku, available: to } }),
  );

Then.Fact('the stock of {sku} rises from {from:int} to {to:int}')
  .updatedIn(
    stockDb.tables.stock,
    (updated, { sku, from, to }) =>
      updated.should.contain({ before: { sku, available: from }, after: { sku, available: to } }),
  );

Then.Fact('the stock is untouched').not.changedIn(stockDb.tables.stock, immediately());

// inventory publishes before answering, but the suite's consumer receives the
// message a little later: the window absorbs that delivery lag.
Then.Fact('inventory announces that the order {orderId:string} is confirmed')
  .sent(
    stockEvents.topics.inventory,
    within('10s'),
    (published, { orderId }) =>
      published.should.contain({ type: 'OrderConfirmed', payload: { orderId } }),
  );

Then.Fact('inventory announces a shortage for the order {orderId:string}: {requested:int} requested, {available:int} available')
  .sent(
    stockEvents.topics.inventory,
    within('10s'),
    (published, { orderId, requested, available }) =>
      published.should.contain({ type: 'StockShortage', payload: { orderId, requested, available } }),
  );

Then.Fact('inventory announces nothing').not.sent(stockEvents.topics.inventory, immediately());
