import { Actors, Given, Then, When } from '@semantic-cucumber/cucumber';

import { placeOrder } from '../semantics/domains/use-cases';
import { reservations } from '../semantics/systems/aliased';
import { giftCards } from '../semantics/systems/annotated';
import { reviews } from '../semantics/systems/built';
import ratings from '../semantics/systems/by-default';
import { courier } from '../semantics/systems/courier';
import { stores } from '../semantics/systems/grouped';
import { coupons } from '../semantics/systems/named';
import { groupedShelves, shelf, slicedSkus } from '../semantics/systems/shelf';
import { returns } from '../semantics/systems/subclassed';
import { wishlists as savedProducts } from '../semantics/systems/wishlists';

// The forms under test.
const shelfRows = shelf.tables.aliased;
const { sendReceipt } = courier;
const carrier = courier;

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

Given.Fact('no courier can come').applyIn(carrier, (api) => api.bookPickup.unavailable());

When.ActorPerforms('{actor} orders the product {sku:string}', ({ actor, sku }) => actor.performs(placeOrder, { sku }));

Then.HttpStatus('{actor} receives {int}');

Then.Fact('a receipt is sent').requested(sendReceipt, (calls) => calls.should.haveCount(1));

Then.Fact('a gift card is recorded for {sku:string}').createdIn(giftCards.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a voucher is recorded for {sku:string}').createdIn(stores.vouchers.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a review is recorded for {sku:string}').createdIn(reviews.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a return is recorded for {sku:string}').createdIn(returns.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a coupon is recorded for {sku:string}').createdIn(coupons.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a wishlist is recorded for {sku:string}').createdIn(savedProducts.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a stock hold is recorded for {sku:string}').createdIn(reservations.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a rating is recorded for {sku:string}').createdIn(ratings.tables.rows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('the aliased shelf is filled for {sku:string}').createdIn(shelfRows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('the bracketed shelf is filled for {sku:string}').createdIn(shelf.tables['bracketed'], (created, { sku }) => created.should.contain({ sku }));
Then.Fact('the grouped shelves are filled for {sku:string}').changedIn(groupedShelves, (moved, { sku }) =>
  moved.should.match({ byLeaf: { 'db:shelf.groupedFirst': { byLeaf: { 'db:shelf.groupedFirst.created': [{ sku }] } } } }),
);
Then.Fact('the sliced shelf is filled for {sku:string}').changedIn(slicedSkus, (skus, { sku }) => skus.should.contain(sku));
