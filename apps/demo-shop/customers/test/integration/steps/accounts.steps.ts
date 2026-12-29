import assert from 'node:assert/strict';
import { Given, immediately, Then, ValueIs, When, within } from '@semantic-cucumber/cucumber';
import { verifyToken } from '../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../semantics/auth-secret';
import { customerIdOf } from '../semantics/actors/customer.actor';
import {
  addAddress,
  chooseDefaultAddress,
  deleteAccount,
  readCustomer,
  readDefaultAddress,
  readOwnAccount,
  signIn,
  signUp,
} from '../semantics/domains/accounts/use-cases';
import { customerEvents } from '../semantics/domains/accounts/views/customer-events';
import { customersDb } from '../semantics/domains/accounts/views/customers.db';

Given.Fact('{customer} has an account with the password {password:string}').applyIn(customersDb, (customersDb, { customer, password }) =>
  customersDb.hasAccount({ id: customer.customerId, email: customer.email, name: customer.name, password }),
);

Given.Fact('the account of {customer} was deleted').applyIn(customersDb, (customersDb, { customer }) =>
  customersDb.hasDeletedAccount(customer.customerId),
);

Given.Fact('{customer} failed to sign in five times in a row').applyIn(customersDb, (customersDb, { customer }) =>
  customersDb.lock(customer.customerId),
);

Given.Fact('{customer} has the default address {addressId:string} in {city:string}').applyIn(customersDb, (customersDb, { customer, addressId, city }) =>
  customersDb.hasAddress({ id: addressId, customerId: customer.customerId, city, preference: 'DEFAULT' }),
);

Given.Fact('{customer} has another address {addressId:string} in {city:string}').applyIn(customersDb, (customersDb, { customer, addressId, city }) =>
  customersDb.hasAddress({ id: addressId, customerId: customer.customerId, city, preference: 'OTHER' }),
);

Given.ActorHasRoles('(an )(the ){actor} is allowed to read addresses', ['read-addresses']);

When.ActorPerforms('(a )(the ){actor} signs up as {email:string} named {name:string} with the password {password:string}', 
  ({ actor, email, name, password }) => actor.performs(signUp, { email, name, password }),
);

When.ActorPerforms('{customer} signs in with the password {password:string}', ({ customer, password }) =>
  customer.performs(signIn, { email: customer.email, password }),
);

When.ActorPerforms('(the ){actor} reads the account details', ({ actor }) => actor.performs(readOwnAccount));

When.ActorPerforms('(the ){actor} adds the delivery address {line:string}, {postalCode:string} {city:string}', 
  ({ actor, line, postalCode, city }) => actor.performs(addAddress, { line, postalCode, city }),
);

When.ActorPerforms('(the ){actor} makes {addressId:string} the default address', ({ actor, addressId }) =>
  actor.performs(chooseDefaultAddress, { addressId }),
);

When.ActorPerforms('(the ){actor} deletes the account', ({ actor }) => actor.performs(deleteAccount));

When.ActorPerforms('(the ){actor} reads the account of {customer}', ({ actor, customer }) =>
  actor.performs(readCustomer, { customerId: customer.customerId }),
);

When.ActorPerforms('(an )(the ){actor} reads the default address of {customer}', ({ actor, customer }) =>
  actor.performs(readDefaultAddress, { email: customer.email }),
);

Then.HttpStatus('(the ){actor} receives {int}');

Then.Result('{customer} is given a token').of(signIn, (result, { customer }) =>
  result.body.should.satisfy((body) => {
    const claims = verifyToken(String(body.token), AUTH_SECRET);
    assert.deepEqual({ kind: claims?.kind, sub: claims?.sub }, { kind: 'customer', sub: customer.email });
  }),
);

Then.Result('{actor} is shown the name {name:string}').of(readOwnAccount, (result, { name }) =>
  result.body.should.match({ name }),
);

Then.Result('{actor} is shown the e-mail {email:string}').of(readCustomer, (result, { email }) =>
  result.body.should.match({ email }),
);

Then.Result('(the ){actor} is given an address in {city:string}').of(readDefaultAddress, (result, { city }) =>
  result.body.should.match({ city }),
);

Then.Fact('an account is created for {email:string} named {name:string}')
  .createdIn(
    customersDb.tables.customers,
    (created, { email, name }) => created.should.contain({ id: ValueIs.present(), email, name, password_hash: ValueIs.present(), status: 'ACTIVE' }),
  );

Then.Fact('no account is created').not.createdIn(customersDb.tables.customers, immediately());

Then.Fact('no account is changed').not.changedIn(customersDb.tables.customers, immediately());

Then.Fact('the account of {customer} is anonymized')
  .updatedIn(
    customersDb.tables.customers,
    (updated, { customer }) =>
      updated.should.contain({
        before: { id: customer.customerId, email: customer.email },
        after: { id: customer.customerId, email: `deleted-${customer.customerId}@anonymized.invalid`, name: 'Deleted customer', status: 'DELETED' },
      }),
  );

Then.Fact('the address {line:string} in {city:string} is recorded as the default one of {customer}')
  .createdIn(
    customersDb.tables.addresses,
    (created, { line, city, customer }) =>
      created.should.contain({ line, city, customer_id: customer.customerId, preference: 'DEFAULT' }),
  );

Then.Fact('no address is recorded').not.createdIn(customersDb.tables.addresses, immediately());

Then.Fact('the default address of {customer} moves from {from:string} to {to:string}')
  .updatedIn(
    customersDb.tables.addresses,
    (updated, { from, to }) => {
      updated.should.contain({ before: { id: from, preference: 'DEFAULT' }, after: { id: from, preference: 'OTHER' } });
      updated.should.contain({ before: { id: to, preference: 'OTHER' }, after: { id: to, preference: 'DEFAULT' } });
    },
  );

Then.Fact('the addresses of {customer} are removed')
  .removedFrom(
    customersDb.tables.addresses,
    (removed, { customer }) => removed.should.contain({ customer_id: customer.customerId }),
  );

// customers publishes before answering, but the suite's consumer receives the message a little later.
Then.Fact('customers announces that {email:string} registered')
  .sent(
    customerEvents.topics.customers,
    within('10s'),
    (published, { email }) => published.should.contain({ type: 'CustomerRegistered', payload: { email } }),
  );

Then.Fact('customers announces nothing').not.sent(customerEvents.topics.customers, immediately());
