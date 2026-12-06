import { UseCases } from '@semantic-cucumber/cucumber';

export const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    route: { method: 'POST', path: '/orders' },
    access: 'restricted',
    exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }),
  },
});
