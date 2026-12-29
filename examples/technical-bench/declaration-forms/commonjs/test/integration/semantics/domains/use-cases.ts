import { UseCases } from '@semantic-cucumber/cucumber';

export const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    route: { method: 'POST', path: '/orders' },
    access: 'public',
    exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }),
  },
});
