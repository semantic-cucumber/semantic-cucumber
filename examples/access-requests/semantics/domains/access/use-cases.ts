import { UseCases } from '@semantic-cucumber/cucumber';

// What the default transport returns: the status and the parsed body.
export type CreatedAccess = { id: string };

// The domain is the folder this file lives in, never a name in the code.
export const requestAccess = UseCases.create({
  // Read from the scenario titles, never derived from the route: "Post accesses"
  // would automate the vocabulary the library is there to replace.
  description: 'Request a support access to an order',
  http: {
    route: { method: 'POST', path: '/v1/accesses' },
    access: 'authenticated',

    exec: (http, { orderId }: { orderId: string }) => http.call<CreatedAccess>({ body: { orderId } }),
  },
});
