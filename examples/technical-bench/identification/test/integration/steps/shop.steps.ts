import { Actors, Given, immediately, Then, When } from '@semantic-cucumber/cucumber';

import { keepInCart, placeOrder } from '../semantics/domains/use-cases';
import { digest, mailbox, notices, receipts } from '../semantics/systems/mailbox';
import { shopDb } from '../semantics/systems/shop.db';
import { warehouse } from '../semantics/systems/warehouse';

// The forms under test: a table taken out of its database, under its own name and under another one.
const { orders } = shopDb.tables;
const { cartLines: basket } = shopDb.tables;

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

Given.Fact('the mail service is down').applyIn(mailbox, (box) => box.unavailable());

Given.Fact('the warehouse cannot reserve any stock').applyIn(warehouse, (api) => api.reserveStock.unavailable());

When.ActorPerforms('{actor} orders the product {sku:string}', ({ actor, sku }) => actor.performs(placeOrder, { sku }));

When.ActorPerforms('{actor} keeps the product {sku:string} in the cart', ({ actor, sku }) => actor.performs(keepInCart, { sku }));

Then.HttpStatus('{actor} receives {int}');

Then.Fact('an order of {sku:string} is recorded').createdIn(orders, (created, { sku }) => created.should.contain({ sku }));

Then.Fact('a cart line of {sku:string} is recorded').createdIn(basket, (created, { sku }) => created.should.contain({ sku }));

Then.Fact('no order is recorded').not.createdIn(orders, immediately());

Then.Fact('the warehouse is asked the stock once').requested(warehouse.readStock, (calls) => calls.should.haveCount(1));

Then.Fact('the shop holds exactly one order, of {sku:string}').holdsIn(
  shopDb,
  (db) => db.orderedSkus(),
  (skus, { sku }) => skus.should.containExactly([sku]),
);

Then.Fact('the cart is empty').holdsIn(
  shopDb,
  (db) => db.skusInCart(),
  (skus) => skus.should.beEmpty(),
);

Then.Fact('the order mail is sent').sent(mailbox.orderPlaced, (calls) => calls.should.haveCount(1));

Then.Fact('the order notices are sent').sent(notices, ({ byLeaf }) => (Object.values(byLeaf)[0] as { should: { haveCount(count: number): void } }).should.haveCount(1));

Then.Fact('the order digest is sent').sent(digest, (entries) => (entries as unknown as { should: { haveCount(count: number): void } }).should.haveCount(1));

Then.Fact('one order mail or receipt is sent').sent(receipts, (entries) => (entries as unknown as { should: { haveCount(count: number): void } }).should.haveCount(1));
