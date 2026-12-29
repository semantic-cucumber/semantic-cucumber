import { Given, Then, throughout, UI, When, within } from '@semantic-cucumber/cucumber';
import { cancelOrder, hideOrder, placeOrder } from '../semantics/domains/orders/use-cases';
import { orderDelivered, orderShipped } from '../semantics/messages/notifications';
import { CartPage } from '../semantics/pages/cart.page';
import { Layout } from '../semantics/pages/layout.page';
import { OrderPage } from '../semantics/pages/order.page';
import { OrdersPage } from '../semantics/pages/orders.page';
import { customers } from '../semantics/systems/customers';
import { live } from '../semantics/systems/notifications';
import { orders } from '../semantics/systems/orders';
import { shipping } from '../semantics/systems/shipping';
import { customerEmail } from '../semantics/actors/customer.actor';
import { centsOf } from './euros';
import { throughAccountMenu, throughTab } from './through-tabs';

// "12 rue des Lilas, 75011 Paris": the line, then the postal code and the city.
const addressOf = (written: string) => {
  const [line = '', rest = ''] = written.split(', ');
  const [postalCode = '', ...city] = rest.split(' ');
  return { id: 'a-1', line, postalCode, city: city.join(' '), preference: 'DEFAULT' };
};

Given.Fact("customers knows the customer's default address {address:string}").applyIn(customers.myProfile, (myProfile, { address }) =>
  myProfile.succeedsWith(200, { id: 'c-customer', email: customerEmail('customer'), name: 'Customer', addresses: [addressOf(address)] }),
);

Given.Fact('orders accepts the order as {orderId:string}').applyIn(orders.placeOrder, (placeOrder, { orderId }) =>
  placeOrder.succeedsWith(201, { id: orderId, status: 'CONFIRMED' }),
);
Given.Fact('orders refuses the order: the product is no longer sold').applyIn(orders.placeOrder, (placeOrder) =>
  placeOrder.failsWith(422, { error: 'the catalogue does not sell desk-lamp' }),
);
Given.Fact('orders is unavailable').applyIn(orders.placeOrder, (placeOrder) => placeOrder.failsWith(503, { error: 'A partner is unavailable' }));

Given.Fact('orders shows {orderId:string}: {quantity:int} {sku:string} at {price:string}, {status:string}')
  .applyIn(
    orders.orderById,
    (orderById, { orderId, quantity, sku, price, status }) =>
      orderById.whenParams({ orderId }).succeedsWith(200, { id: orderId, customer: customerEmail('customer'), sku, quantity, unitPrice: centsOf(price), status }),
  );
Given.Fact('orders lists the orders:').applyIn(orders.myOrders, (myOrders, { table }) =>
  myOrders.succeedsWith(200, table.hashes().map((row) => ({ id: row['id'], sku: row['sku'], quantity: Number(row['quantity']), unitPrice: 2400, status: row['status'] }))),
);
Given.Fact('orders accepts the cancellation of {orderId:string}').applyIn(orders.cancelOrder, (cancelOrder, { orderId }) =>
  cancelOrder.whenParams({ orderId }).succeedsWith(200, { id: orderId, status: 'CANCELLED' }),
);
Given.Fact('orders refuses the cancellation of {orderId:string}: it has shipped').applyIn(orders.cancelOrder, (cancelOrder, { orderId }) =>
  cancelOrder.whenParams({ orderId }).failsWith(409, { error: 'The order is CONFIRMED.' }),
);
Given.Fact('orders cannot cancel {orderId:string}').applyIn(orders.cancelOrder, (cancelOrder, { orderId }) =>
  cancelOrder.whenParams({ orderId }).failsWith(503, { error: 'A partner is unavailable' }),
);
Given.Fact('orders accepts to hide {orderId:string}').applyIn(orders.hideOrder, (hideOrder, { orderId }) => hideOrder.whenParams({ orderId }).succeedsWith(204));

Given.Fact('shipping has no parcel for {orderId:string} yet').applyIn(shipping.shipmentOfOrder, (shipmentOfOrder, { orderId }) =>
  shipmentOfOrder.whenParams({ orderId }).failsWith(404, { error: `No shipment for order ${orderId}.` }),
);
Given.Fact('shipping shows the parcel of {orderId:string} {status:string} with tracking {tracking:string}')
  .applyIn(
    shipping.shipmentOfOrder,
    (shipmentOfOrder, { orderId, status, tracking }) =>
      shipmentOfOrder.whenParams({ orderId }).succeedsWith(200, { id: `s-${orderId}`, orderId, customer: customerEmail('customer'), status, address: null, trackingNumber: tracking }),
  );

When.ActorInteractsWithUI('the {customer} checks out', ({ customer }) => customer.click(CartPage.checkOut));
When.ActorPerforms('the {customer} places the order', ({ customer }) => customer.performs(placeOrder, { giftWrapping: false }));
When.ActorPerforms('the {customer} places the order gift-wrapped', ({ customer }) => customer.performs(placeOrder, { giftWrapping: true }));
When.ActorInteractsWithUI('the {actor} presses {key:string}', ({ actor, key }) => actor.press(key));

When.ActorInteractsWithUI('the {customer} opens their orders', 'the address', ({ customer }) => customer.navigate('/orders'))
  .via('the Orders tab', throughTab('Orders', 'customer'))
  .via('the account menu', throughAccountMenu('My orders', 'customer'));
When.ActorInteractsWithUI('the {customer} opens the order {orderId:string}', ({ customer, orderId }) => customer.navigate(`/orders/${orderId}`));
When.ActorInteractsWithUI('the {customer} stops following the parcel', ({ customer }) => customer.click(OrderPage.stopFollowing));
When.ActorInteractsWithUI('the {customer} starts cancelling the order', ({ customer }) => customer.click(OrderPage.cancel));
When.ActorPerforms('the {customer} cancels the order {orderId:string}', ({ customer, orderId }) => customer.performs(cancelOrder, { orderId }));
When.ActorPerforms('the {customer} hides {orderId:string} from their history', ({ customer, orderId }) => customer.performs(hideOrder, { orderId }));

// The push the live channel would bring: the library sends it on the socket the app opened.
When.MessageReceived('the parcel of {orderId:string} ships with tracking {tracking:string}', (incoming, { orderId, tracking }) =>
  incoming.deliver(orderShipped, { orderId, trackingNumber: tracking }),
);
When.MessageReceived('the parcel of {orderId:string} is delivered', (incoming, { orderId }) => incoming.deliver(orderDelivered, { orderId }));

Then.Fact('orders received an order for {quantity:int} {sku:string}').requested(orders.placeOrder, within('5s'), (calls, { quantity, sku }) =>
  calls.should.contain({ body: { quantity, sku } }),
);
Then.Fact('orders received the cancellation of {orderId:string}').requested(orders.cancelOrder, within('5s'), (calls, { orderId }) => calls.should.contain({ params: { orderId } }));

Then.Fact('the order dialog shows {text:string}').shown(CartPage.deliveryAddress, within('5s'), (rows, { text }) => rows.should.contain({ text }));
Then.Fact('the order dialog is shown').shown(CartPage.checkout, within('5s'), (rows) => rows.should.contain({ heading: 'Place your order' }));
Then.Fact('the order dialog is closed').disappears(CartPage.checkout, within('5s'));

Then.Fact('the order shows the status {status:string}').shown(OrderPage.order, within('5s'), (rows, { status }) => rows.should.contain({ status }));
Then.Fact('the delivery shows {status:string}').shown(OrderPage.delivery, within('5s'), (rows, { status }) => rows.should.contain({ status }));
Then.Fact('the delivery shows {status:string} with tracking {tracking:string}').shown(OrderPage.delivery, within('5s'), (rows, { status, tracking }) =>
  rows.should.contain({ status, tracking }),
);
Then.Fact('the page asks notifications to stop telling about {orderId:string}').sent(live.messages.mute, within('5s'), (frames, { orderId }) =>
  frames.should.contain({ orderId }),
);
Then.Fact('the page asks notifications to stop telling about no order').not.sent(live.messages.mute, throughout('1s'));
Then.Fact('the order says {text:string}').shown(OrderPage.following, within('5s'), (rows, { text }) => rows.should.contain({ text }));
Then.Fact('the tracking of the order reads {text:string}').shown(OrderPage.tracking, within('5s'), (rows, { text }) => rows.should.contain({ text }));
Then.UI.BusinessRefusal('the cancellation is refused').notifiedBy(Layout.toasts, (toasts) => toasts.should.contain({ status: 'error' }));
Then.UI.BusinessRefusal('the order is refused').notifiedBy(Layout.toasts, (toasts) => toasts.should.contain({ status: 'error' }));
Then.Fact('a cancellation to confirm is shown').shown(OrderPage.cancelDialog, within('5s'), (rows) => rows.should.contain({ heading: 'Cancel this order?' }));

Then.Fact('the history lists:').shown(OrdersPage.orders, within('5s'), (rows, { table }) => rows.should.contain(table));
Then.Fact('{orderId:string} is no longer in the history').disappears(OrdersPage.orders, within('5s'), (gone, { orderId }) =>
  gone.should.contain({ id: orderId }),
);

Then.Fact('the order shows {name:string} with the photo {photo:string}, {amount:string}').shown(OrderPage.item, within('5s'), (rows, { name, photo, amount }) =>
  rows.should.contain({ name, photo, amount }),
);
Then.Fact('the order shows {name:string} without a photo, {amount:string}').shown(OrderPage.item, within('5s'), (rows, { name, amount }) =>
  rows.should.contain({ name, photo: '', amount }),
);
