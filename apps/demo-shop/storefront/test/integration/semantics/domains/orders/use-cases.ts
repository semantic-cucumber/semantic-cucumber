import { UI, UseCases } from '@semantic-cucumber/cucumber';

import { orderDelivered, orderShipped } from '../../messages/notifications';
import { CartPage } from '../../pages/cart.page';
import { OrderPage } from '../../pages/order.page';
import { OrdersPage } from '../../pages/orders.page';

export const placeOrder = UseCases.create({
  description: 'Place the order in the cart',
  ui: {
    access: 'authenticated',
    exec: async (customer, { giftWrapping }: { readonly giftWrapping: boolean }) => {
      await customer.open(CartPage);
      if (giftWrapping) await customer.check(CartPage.giftWrap);
      await customer.click(CartPage.checkOut);
      await customer.confirm(CartPage.checkout);
    },
  },
});

export const cancelOrder = UseCases.create({
  description: 'Cancel an order',
  ui: {
    access: 'authenticated',
    exec: async (customer, { orderId }: { orderId: string }) => {
      await customer.open(OrderPage, { orderId });
      await customer.click(OrderPage.cancel);
      await customer.confirm(OrderPage.cancelDialog);
    },
  },
});

export const hideOrder = UseCases.create({
  description: 'Hide an order from the history',
  ui: {
    access: 'authenticated',
    exec: async (customer, { orderId }: { orderId: string }) => {
      await customer.open(OrdersPage);
      await customer.click(UI.by.role('button', { name: `Hide ${orderId} from my history` }));
    },
  },
});

// What the page does when the live channel brings the news of a parcel.
export const showParcelLeft = UseCases.create({
  description: 'Show the customer the parcel left',
  message: orderShipped,
});

export const showParcelDelivered = UseCases.create({
  description: 'Show the customer the parcel was delivered',
  message: orderDelivered,
});
