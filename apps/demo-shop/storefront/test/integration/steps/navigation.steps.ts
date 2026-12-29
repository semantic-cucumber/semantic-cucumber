import { Then, When, within } from '@semantic-cucumber/cucumber';
import { CartPage } from '../semantics/pages/cart.page';
import { HomePage } from '../semantics/pages/home.page';
import { Layout } from '../semantics/pages/layout.page';
import { throughTab } from './through-tabs';

When.ActorInteractsWithUI('a {actor} opens the home page', ({ actor }) => actor.navigate('/'));
When.ActorInteractsWithUI('the {actor} chooses to sign in', ({ actor }) => actor.click(HomePage.signIn));
When.ActorInteractsWithUI('the {actor} chooses to browse the catalog', ({ actor }) => actor.click(HomePage.browse));

When.ActorInteractsWithUI('the {customer} opens their cart', 'the address', ({ customer }) => customer.navigate('/cart'))
  .via('the Cart tab', throughTab('Cart', 'customer'));

// Signed out, no tab leads there: only a link does — another action, not another way of doing it.
When.ActorInteractsWithUI('the {customer} follows a link to their cart', ({ customer }) => customer.navigate('/cart'));

Then.Fact('the home page presents the shop').shown(HomePage.hero, within('5s'), (rows) =>
  rows.should.contain({ heading: 'Everything for your desk, delivered' }),
);
// What a page shows is read now, a state: the cart was perhaps already there before the When.
Then.Fact('the cart is shown').shown(CartPage.cart, within('5s'), (rows) => rows.should.contain({ heading: 'Cart' }));

// A click on a tab: the router handles it, the app is not reloaded, what it holds in the page survives.
When.ActorInteractsWithUI('the {customer} goes to the {tab:string} tab', ({ customer, tab }) => customer.choose(Layout.tabs, tab));
