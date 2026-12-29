import { Messages, UseCases, type HttpClient } from '../../src/index';

/** Compiled, never run: what `http.call` takes follows the path of the route. */
UseCases.create({
  description: 'Cancel an order',
  http: {
    route: { method: 'POST', path: '/orders/:id/cancel' },
    access: 'authenticated',
    exec: async (http, { orderId }: { orderId: string }) => {
      await http.call({ params: { id: orderId } });
      await http.call<{ state: string }>({ params: { id: orderId }, query: 'force=true' });
      await http.call({ path: `/orders/${orderId}/cancel` });
      // @ts-expect-error — the route names :id.
      await http.call({ params: { orderId } });
      // @ts-expect-error — a name the route does not write.
      await http.call({ params: { id: orderId, force: 'true' } });
      // @ts-expect-error — the parameter is missing.
      await http.call<{ state: string }>();
      // @ts-expect-error — a path is used as written, without params.
      await http.call({ path: '/orders/1/cancel', params: { id: orderId } });
    },
  },
});

UseCases.create({
  description: 'Export the lines of an order',
  http: {
    route: { method: 'GET', path: '/orders/:orderId.csv/lines/:from-:to' },
    access: 'authenticated',
    exec: async (http) => {
      await http.call({ params: { orderId: 'o-1', from: 1, to: 2 } });
      // @ts-expect-error — the three names of the route.
      await http.call({ params: { orderId: 'o-1' } });
    },
  },
});

UseCases.create({
  description: 'List the orders',
  http: {
    route: { method: 'GET', path: '/orders' },
    access: 'authenticated',
    exec: async (http) => {
      await http.call();
      await http.call({ params: {} });
      const prepared: NonNullable<Parameters<HttpClient['call']>[0]> = { query: 'page=2' };
      await http.call(prepared);
      await http.call({ path: '/orders', params: {} });
    },
  },
});

UseCases.create({
  description: 'Read an order',
  http: {
    current: {
      route: { method: 'GET', path: '/orders/:id' },
      access: 'authenticated',
      exec: (http, { orderId }: { orderId: string }) => http.call({ params: { id: orderId } }),
    },
    legacy: {
      route: { method: 'GET', path: '/api/orders/:reference' },
      access: 'authenticated',
      // @ts-expect-error — this trigger's own route names :reference.
      exec: (http, { orderId }: { orderId: string }) => http.call({ params: { id: orderId } }),
    },
  },
});

declare const anyRoute: HttpClient;
void anyRoute.call({ params: { whatever: 1 } });
void anyRoute.call();

declare const base: string;
declare const condition: boolean;
declare const http: HttpClient<'/orders/:orderId'>;
void http.call({ path: '/orders/o-1', params: {} });
declare const bracketed: HttpClient<'/search/{:term}/[:page]|:sort^:from<:to>"%:size\\:last`'>;
void bracketed.call({ params: { term: 't', page: 1, sort: 's', from: 1, to: 2, size: 3, last: 4 } });

UseCases.create({
  description: 'Read under a base path',
  http: { route: { method: 'GET', path: `/${base}` }, access: 'public', exec: (client) => client.call({ params: { id: 'o-1' } }) },
});

UseCases.create({
  description: 'Read an order or a cart',
  http: {
    route: { method: 'GET', path: condition ? '/orders/:orderId' : '/carts/:cartId' },
    access: 'public',
    exec: async (client) => {
      await client.call({ params: { orderId: 'o-1' } });
      await client.call({ params: { cartId: 'c-1' } });
      // @ts-expect-error — neither path names :id.
      await client.call({ params: { id: 'o-1' } });
    },
  },
});

const table = {
  current: { route: { method: 'GET' as const, path: '/orders' }, access: 'public' as const, exec: (client: HttpClient) => client.call() },
};
const relayed = Messages.create<{ id: string }>({ topic: 'orders', name: 'OrderPlaced' });
export const explicitTable = UseCases.create<typeof table>({ description: 'Read the orders', http: table });
export const explicitTriggered = UseCases.create<typeof table, { id: string }>({ description: 'Read the orders', http: table, message: relayed });
export const explicitSingle = UseCases.create<string, { id: string }>({
  description: 'Read an order',
  http: { route: { method: 'GET', path: '/orders/:orderId' }, access: 'public', exec: (client, { id }) => (client.call({ params: { orderId: id } }), id) },
});
explicitTable.by('current');
explicitTriggered.by('current');
// @ts-expect-error — only a declared trigger.
explicitTable.by('legacy');
