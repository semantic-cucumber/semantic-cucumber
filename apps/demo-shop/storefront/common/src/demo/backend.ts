import type { ParcelNews } from '../live';
import { catalogService } from './catalog';
import { customersService } from './customers';
import { DATABASE_KEY, loadDatabase, saveDatabase, type KeyValueStore } from './database';
import { refused, route, type DemoResponse, type DemoService } from './http';
import { ordersService, shippingService } from './orders';
import { advanceParcels } from './parcels';
import { inventoryService, notificationsService } from './stock';

/** Each service behind its own prefix, as the gateway a deployment would put in front of them. */
const SERVICES: ReadonlyMap<string, DemoService> = new Map([
  ['customers', customersService],
  ['catalog', catalogService],
  ['orders', ordersService],
  ['shipping', shippingService],
  ['inventory', inventoryService],
  ['notifications', notificationsService],
]);

export interface DemoCallIn {
  readonly method: string;
  /** A path of the page's origin, `/api/<service>/…`, with its query. */
  readonly url: URL;
  readonly body: string | null;
  readonly authorization: string | null;
}

export interface DemoBackend {
  answer(call: DemoCallIn): DemoResponse;
  /** One beat of the demo's clock: the parcels whose time has come move, and say so. */
  tick(): ParcelNews[];
  reset(): void;
}

/**
 * The services of demo-shop, answered from a database kept in a store. It is read again at each call, so that two
 * tabs of the demo see the same shop.
 */
export function createDemoBackend(store: KeyValueStore, now: () => number): DemoBackend {
  return {
    answer(call: DemoCallIn): DemoResponse {
      const [, api, service, ...rest] = call.url.pathname.split('/');
      const routes = api === 'api' && service !== undefined ? SERVICES.get(service) : undefined;
      if (routes === undefined) return refused(404, `No service at ${call.url.pathname}.`);
      const database = loadDatabase(store, now());
      const response = route(routes, {
        request: { method: call.method.toUpperCase(), path: `/${rest.join('/')}`, query: call.url.searchParams, body: parsedBody(call.body), token: bearerOf(call.authorization) },
        database,
        now: now(),
      });
      if (call.method.toUpperCase() !== 'GET') saveDatabase(store, database);
      return response;
    },

    tick(): ParcelNews[] {
      const database = loadDatabase(store, now());
      const news = advanceParcels(database, now());
      if (news.length > 0) saveDatabase(store, database);
      return news;
    },

    reset(): void {
      store.removeItem(DATABASE_KEY);
    },
  };
}

function parsedBody(body: string | null): unknown {
  if (body === null || body === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function bearerOf(authorization: string | null): string | null {
  return authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : null;
}
