import { signIn, signOut } from '../semantics/domains/account/use-cases';
import { Browser, Given, Then, UI, When, within } from '@semantic-cucumber/cucumber';
import { sessionTokenFor } from '../semantics/actors/customer.actor';
import { AccountPage } from '../semantics/pages/account.page';
import { Layout } from '../semantics/pages/layout.page';
import { LoginPage } from '../semantics/pages/login.page';
import { customers } from '../semantics/systems/customers';
import { throughAccountMenu } from './through-tabs';

Given.Fact('customers accepts the password of {email:string}').applyIn(customers.signIn, (signIn, { email }) =>
  signIn.succeedsWith(200, { token: sessionTokenFor(email) }),
);
Given.Fact('customers refuses the password').applyIn(customers.signIn, (signIn) => signIn.failsWith(401, { error: 'Wrong e-mail or password.' }));

// Signing in is under test here: played by an anonymous visitor, the cookie the app sets is an observed output.
When.ActorPerforms('a {visitor} signs in as {email:string} with the password {password:string}', 'the button', ({ visitor, email, password }) =>
  visitor.performs(signIn.by('byButton'), { email, password }),
).via('the Enter key', ({ visitor, email, password }) => visitor.performs(signIn.by('byEnterKey'), { email, password }));

// The account has no tab: the menu under the signed-in address leads to it.
When.ActorInteractsWithUI('(the ){actor} opens their account', 'the address', ({ actor }) => actor.navigate('/account'))
  .via('the account menu', throughAccountMenu('My account', 'actor'));
When.ActorPerforms('the {customer} signs out', ({ customer }) => customer.performs(signOut));

Then.Fact('customers received a sign-in for {email:string}').requested(customers.signIn, within('5s'), (calls, { email }) => calls.should.contain({ body: { email } }));

Then.Fact('a session cookie is set').holdsIn(Browser.cookies, within('5s'), (cookies) => cookies.should.contain({ name: 'session' }));
Then.Fact('no session cookie is set').holdsIn(Browser.cookies, within('5s'), (cookies) => cookies.where({ name: 'session' }).should.beEmpty());

Then.Fact('the header shows {email:string} signed in').shown(Layout.identity, within('5s'), (rows, { email }) =>
  rows.should.contain({ text: email }),
);
Then.Fact('the account shows {email:string} signed in').shown(AccountPage.signedIn, within('5s'), (rows, { email }) =>
  rows.should.contain({ email }),
);
Then.UI.AccessDenied('the sign-in is refused').notifiedBy(LoginPage.error);
Then.Fact('a sign-in error reads {text:string}').shown(LoginPage.error, within('5s'), (rows, { text }) => rows.should.contain({ text }));

When.ActorInteractsWithUI('the {customer} opens their account menu', ({ customer }) => customer.click(UI.by.testId('signed-in-as')));
When.ActorInteractsWithUI('the {customer} chooses {entry:string} in their account menu', ({ customer, entry }) => customer.choose(Layout.accountMenu, entry));
When.ActorInteractsWithUI('the {customer} clicks elsewhere on the page', ({ customer }) => customer.click(UI.by.css('.promo')));

Then.Fact('the account menu offers:').shown(Layout.accountMenuEntries, within('5s'), (rows, { table }) =>
  rows.should.containExactly(table.hashes().map((row) => ({ text: row['entry'] ?? '' }))),
);
Then.Fact('the account menu is open').shown(Layout.accountMenu, within('5s'), (rows) => rows.should.contain({ expanded: true }));
Then.Fact('the account menu is closed').shown(Layout.accountMenu, within('5s'), (rows) => rows.should.contain({ expanded: false }));
