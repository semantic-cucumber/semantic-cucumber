import { addAddress, closeAccount, makeDefaultAddress } from '../semantics/domains/account/use-cases';
import { Given, once, Then, UI, When, within } from '@semantic-cucumber/cucumber';
import { customerEmail } from '../semantics/actors/customer.actor';
import { AccountPage } from '../semantics/pages/account.page';
import { Layout } from '../semantics/pages/layout.page';
import { customers } from '../semantics/systems/customers';

Given.Fact('customers knows the addresses of the customer:').applyIn(customers.myProfile, (myProfile, { table }) =>
  myProfile.succeedsWith(200, {
    id: 'c-customer',
    email: customerEmail('customer'),
    name: 'Customer',
    addresses: table.hashes().map((row) => ({ id: row['id'], line: row['line'], postalCode: row['postal code'], city: row['city'], preference: row['preference'] })),
  }),
);
Given.Fact('customers accepts a new address as {addressId:string}').applyIn(customers.addAddress, (addAddress, { addressId }) =>
  addAddress.succeedsWith(201, { id: addressId, preference: 'OTHER' }),
);
Given.Fact('customers accepts {addressId:string} as the default address').applyIn(customers.makeDefaultAddress, (makeDefaultAddress, { addressId }) =>
  makeDefaultAddress.whenParams({ addressId }).succeedsWith(200, { id: addressId, preference: 'DEFAULT' }),
);
Given.Fact('customers accepts to close the account').applyIn(customers.closeAccount, (closeAccount) => closeAccount.succeedsWith(204));

When.ActorPerforms('the {customer} adds the address {line:string}, {postalCode:string} {city:string}', ({ customer, line, postalCode, city }) =>
  customer.performs(addAddress, { line, postalCode, city }),
);
When.ActorPerforms('the {customer} makes {address:string} their default address', ({ customer, address }) => customer.performs(makeDefaultAddress, { address }));
When.ActorInteractsWithUI('the {customer} starts closing their account', ({ customer }) => customer.click(AccountPage.closeAccount));
When.ActorPerforms('the {customer} closes their account', ({ customer }) => customer.performs(closeAccount));

Then.Fact('the account lists:').shown(AccountPage.addresses, within('5s'), (rows, { table }) => rows.should.contain(table));
Then.Fact('the address dialog is closed').not.shown(AccountPage.newAddress, once.shown(Layout.toasts));
Then.Fact('closing the account is to confirm').shown(AccountPage.closeDialog, within('5s'), (rows) =>
  rows.should.contain({ heading: 'Close your account?' }),
);

Then.Fact('customers received the address {line:string}, {postalCode:string} {city:string}')
  .requested(
    customers.addAddress,
    within('5s'),
    (calls, { line, postalCode, city }) => calls.should.contain({ body: { line, postalCode, city } }),
  );
Then.Fact('customers received {addressId:string} as the default address').requested(customers.makeDefaultAddress, within('5s'), (calls, { addressId }) =>
  calls.should.contain({ params: { addressId } }),
);
Then.Fact('customers received the closing of the account').requested(customers.closeAccount, within('5s'), (calls) =>
  calls.should.haveCount(1),
);
