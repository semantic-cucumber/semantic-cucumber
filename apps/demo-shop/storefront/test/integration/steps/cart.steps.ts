import { Given, immediately, Then, throughout, UI, When, within } from '@semantic-cucumber/cucumber';
import { increaseQuantity, putBackInCart, removeFromCart, setAsideForLater } from '../semantics/domains/cart/use-cases';
import { CartPage } from '../semantics/pages/cart.page';
import { orders } from '../semantics/systems/orders';
import { shopStorage, type CartLine } from '../semantics/storage';
import { centsOf } from './euros';
import { shopPhotosOf } from './shop-photos';

const skuOf = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
// A line keeps the photo the product had when it was put in, as the storefront does.
const lineOf = (name: string, price: string, quantity: number): CartLine => ({ sku: skuOf(name), name, price: centsOf(price), quantity, image: shopPhotosOf(skuOf(name)).image });

Given.Fact('the customer has previously put {quantity:int} {name:string} at {price:string} in their cart').applyIn(shopStorage, (storage, { quantity, name, price }) =>
  storage.keys.cart.write([lineOf(name, price, quantity)]),
);
Given.Fact('the customer has previously put in their cart:').applyIn(shopStorage, (storage, { table }) =>
  storage.keys.cart.write(table.hashes().map((row) => lineOf(row['name'] ?? '', row['price'] ?? '0', Number(row['quantity'])))),
);
Given.Fact('the customer has previously set aside {quantity:int} {name:string} at {price:string} for later').applyIn(shopStorage, (storage, { quantity, name, price }) =>
  storage.keys.savedForLater.write([lineOf(name, price, quantity)]),
);

When.ActorPerforms('the {customer} increases the quantity of {name:string}', ({ customer, name }) => customer.performs(increaseQuantity, { name }));
When.ActorPerforms('the {customer} removes {name:string} from their cart', ({ customer, name }) => customer.performs(removeFromCart, { name }));

When.ActorPerforms('the {customer} sets {name:string} aside for later', 'by dragging', ({ customer, name }) => customer.performs(setAsideForLater.by('byDragging'), { name }))
  .via('by its button', ({ customer, name }) => customer.performs(setAsideForLater.by('byButton'), { name }));
When.ActorPerforms('the {customer} puts {name:string} back in their cart', 'by dragging', ({ customer, name }) => customer.performs(putBackInCart.by('byDragging'), { name }))
  .via('by its button', ({ customer, name }) => customer.performs(putBackInCart.by('byButton'), { name }));
When.ActorInteractsWithUI('the {customer} chooses gift wrapping', ({ customer }) => customer.check(CartPage.giftWrap));
When.ActorInteractsWithUI('the {customer} no longer wants gift wrapping', ({ customer }) => customer.uncheck(CartPage.giftWrap));

Then.Fact('the cart holds {quantity:string} {name:string} for {total:string}').shown(CartPage.lines, within('5s'), (rows, { quantity, name, total }) =>
  rows.should.contain({ name, quantity, total }),
);
Then.Fact('the cart shows {name:string} with the photo {photo:string}').shown(CartPage.photos, within('5s'), (rows, { name, photo }) =>
  rows.should.contain({ name, photo }),
);
Then.Fact('the cart totals {amount:string}').shown(CartPage.total, within('5s'), (rows, { amount }) => rows.should.contain({ amount }));
Then.Fact('the cart is empty').shown(CartPage.empty, within('5s'));
Then.Fact('{name:string} is no longer in the cart').shown(CartPage.lines, throughout('500ms'), (rows, { name }) =>
  rows.filter((row) => row.name === name).should.beEmpty(),
);

// The cart the browser keeps: what a returning customer will find.
Then.Fact('the browser keeps {quantity:int} {sku:string} in the cart').changedIn(shopStorage.keys.cart, within('5s'), (lines, { quantity, sku }) =>
  lines.should.contain({ sku, quantity }),
);
Then.Fact('the browser keeps {sku:string} in the cart with the photo {photo:string}').changedIn(shopStorage.keys.cart, within('5s'), (lines, { sku, photo }) =>
  lines.should.contain({ sku, image: photo }),
);
Then.Fact('the browser keeps an empty cart').changedIn(shopStorage.keys.cart, within('5s'), (lines) => lines.should.beEmpty());

Then.Fact('{name:string} is set aside for later').shown(CartPage.savedForLater, within('5s'), (rows, { name }) => rows.should.contain({ name }));
Then.Fact('nothing is set aside for later').shown(CartPage.savedForLater, throughout('500ms'), (rows) => rows.should.beEmpty());
Then.Fact('the browser keeps {quantity:int} {sku:string} for later').changedIn(shopStorage.keys.savedForLater, within('5s'), (lines, { quantity, sku }) =>
  lines.should.contain({ sku, quantity }),
);
// Set aside before the order and left alone by it: a state, no write of the When.
Then.Fact('the browser still keeps {quantity:int} {sku:string} for later').holdsIn(shopStorage.keys.savedForLater, within('5s'), (lines, { quantity, sku }) =>
  lines.should.contain({ sku, quantity }),
);
Then.Fact('gift wrapping costs {cost:string}').shown(CartPage.giftWrapCost, within('5s'), (rows, { cost }) => rows.should.contain({ cost }));
Then.Fact('gift wrapping costs nothing').not.shown(CartPage.giftWrapCost, immediately());
Then.Fact('gift wrapping is ticked').shown(CartPage.giftWrap, within('5s'), (box) => box.should.beChecked());
Then.Fact('gift wrapping is unticked').shown(CartPage.giftWrap, within('5s'), (box) => box.should.beUnchecked());

Then.Fact('orders received a gift-wrapped order for {quantity:int} {sku:string}').requested(orders.placeOrder, within('5s'), (calls, { quantity, sku }) =>
  calls.should.contain({ body: { sku, quantity, giftWrap: true } }),
);
Then.Fact('orders received no gift wrapping').requested(orders.placeOrder, within('5s'), (calls) => {
  calls.should.haveAtLeast(1);
  calls.filter(({ body }) => (body as { giftWrap?: boolean }).giftWrap !== undefined).should.beEmpty();
});
