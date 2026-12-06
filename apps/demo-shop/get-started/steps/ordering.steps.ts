import { Given, Then, When } from '@semantic-cucumber/cucumber';

import { placeOrder } from '../semantics/use-cases';

Given.ActorSignedOut('(the ){actor} is not signed in');

When.ActorPerforms('(the ){customer} orders {quantity:int} unit(s) of {sku:string}', ({ customer, quantity, sku }) =>
  customer.performs(placeOrder, { sku, quantity }),
);

Then.HttpStatus('(the ){actor} receives {int}');
