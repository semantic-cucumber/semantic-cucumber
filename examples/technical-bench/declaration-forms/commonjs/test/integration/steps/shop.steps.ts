import { Actors, Given, Then, When } from '@semantic-cucumber/cucumber';

import { placeOrder } from '../semantics/domains/use-cases';
import { courier } from '../semantics/systems/courier';
import { shelf } from '../semantics/systems/shelf';

const shelfRows = shelf.tables.aliased;
const { askPickup } = courier;

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

When.ActorPerforms('{actor} orders the product {sku:string}', ({ actor, sku }) => actor.performs(placeOrder, { sku }));

Then.HttpStatus('{actor} receives {int}');

Then.Fact('the shelf is filled for {sku:string}').createdIn(shelfRows, (created, { sku }) => created.should.contain({ sku }));
Then.Fact('a pickup is asked for').requested(askPickup, (calls) => calls.should.haveCount(1));
