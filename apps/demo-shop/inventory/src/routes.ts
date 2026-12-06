import type { JsonRequest, JsonResponse } from '../../shared/src/json-http-server.ts';
import { claimsOf } from '../../shared/src/tokens.ts';
import { parseReleaseRequest, releaseStock } from './release-stock.ts';
import { parseReservationRequest, reserveStock, type ReserveStockDependencies, type StockStore } from './reserve-stock.ts';
import { parseRestockRequest, restock, type Restocking } from './restock.ts';
import { skusAsked, type StockLevels } from './stock-levels.ts';

export interface InventoryDependencies extends ReserveStockDependencies {
  readonly stock: StockStore & StockLevels & Restocking;
  readonly authSecret: string;
}

// Whoever may take stock for an order may give it back.
const RESERVE_RIGHT = 'reserve';

export async function routeRequest(request: JsonRequest, dependencies: InventoryDependencies): Promise<JsonResponse> {
  if (request.method === 'GET' && request.path === '/health') return { status: 200, body: { status: 'UP' } };
  if (request.method === 'POST' && request.path === '/reservations') return reserve(request, dependencies);
  if (request.method === 'POST' && request.path === '/releases') return release(request, dependencies);
  if (request.method === 'GET' && request.path === '/stock') return showStock(request, dependencies);
  if (request.method === 'POST' && request.path === '/restocks') return receiveStock(request, dependencies);
  return { status: 404, body: { error: `No route for ${request.method} ${request.path}.` } };
}

async function reserve(request: JsonRequest, dependencies: InventoryDependencies): Promise<JsonResponse> {
  const refusal = refusalOf(request, dependencies);
  if (refusal !== undefined) return refusal;

  const parsed = parseReservationRequest(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  return { status: 200, body: { outcome: await reserveStock(parsed.request, dependencies) } };
}

async function release(request: JsonRequest, dependencies: InventoryDependencies): Promise<JsonResponse> {
  const refusal = refusalOf(request, dependencies);
  if (refusal !== undefined) return refusal;

  const parsed = parseReleaseRequest(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  await releaseStock(parsed.request, dependencies.stock);
  return { status: 204, body: undefined };
}

// Anybody reads the stock: the storefront tells a visitor what is out of stock, and when it comes back.
async function showStock(request: JsonRequest, dependencies: InventoryDependencies): Promise<JsonResponse> {
  const skus = skusAsked(request.query);
  if (skus === undefined) return { status: 400, body: { error: 'skus is required: ?skus=a,b.' } };
  return { status: 200, body: await dependencies.stock.levelsOf(skus) };
}

// The warehouse alone says what arrived, or when the next delivery comes.
async function receiveStock(request: JsonRequest, dependencies: InventoryDependencies): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'warehouse') return { status: 403, body: { error: 'Only the warehouse restocks.' } };

  const parsed = parseRestockRequest(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  const level = await restock(parsed.request, dependencies);
  return level === undefined ? { status: 404, body: { error: `No product ${parsed.request.sku} in stock.` } } : { status: 200, body: level };
}

// Two distinct refusals: 401 when the caller is not a known internal service,
// 403 when it is one but was not granted the right to reserve.
function refusalOf(request: JsonRequest, dependencies: InventoryDependencies): JsonResponse | undefined {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims?.kind !== 'service') return { status: 401, body: { error: 'An internal service token is required.' } };
  if (!claims.rights.includes(RESERVE_RIGHT)) {
    return { status: 403, body: { error: `The right "${RESERVE_RIGHT}" is required.` } };
  }
  return undefined;
}
