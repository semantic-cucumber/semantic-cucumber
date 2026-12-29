import { UseCases } from '@semantic-cucumber/cucumber';

import { customerDeleted, customerRegistered } from '../../messages/customers';
import { orderConfirmed, stockReplenished, stockShortage } from '../../messages/inventory';
import { orderDelivered, orderShipped } from '../../messages/shipping';

// A visitor asks without signing in: the e-mail says where to write.
export const askStockAlert = UseCases.create({
  description: 'Ask to hear when a product is back in stock',
  http: {
    route: { method: 'POST', path: '/stock-alerts' },
    access: 'public',
    exec: (http, { sku, email }: { sku: string; email: string }) => http.call({ body: { sku, email } }),
  },
});

// The id is the only key to an alert: whoever was given it may take it back.
export const cancelStockAlert = UseCases.create({
  description: 'Take a stock alert back',
  http: {
    route: { method: 'DELETE', path: '/stock-alerts/:alertId' },
    access: 'public',
    exec: (http, { alertId }: { alertId: string }) => http.call({ params: { alertId } }),
  },
});

export const mailOrderConfirmation = UseCases.create({
  description: 'Mail the customer that the order is confirmed',
  message: orderConfirmed,
});

export const tellOrderAwaitsStock = UseCases.create({
  description: 'Tell the customer the order awaits stock',
  message: stockShortage,
});

export const mailParcelLeft = UseCases.create({
  description: 'Mail the customer that the parcel left',
  message: orderShipped,
});

export const tellParcelLeft = UseCases.create({
  description: 'Tell the customer the parcel left',
  message: orderShipped,
});

export const tellParcelDelivered = UseCases.create({
  description: 'Tell the customer the parcel was delivered',
  message: orderDelivered,
});

export const welcomeCustomer = UseCases.create({
  description: 'Welcome a new customer',
  message: customerRegistered,
});

export const confirmAccountDeletion = UseCases.create({
  description: 'Confirm the deletion of an account',
  message: customerDeleted,
});

export const tellProductBack = UseCases.create({
  description: 'Tell those waiting that a product is back in stock',
  message: stockReplenished,
});
