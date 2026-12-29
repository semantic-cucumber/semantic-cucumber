import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { createPool } from 'mysql2/promise';

const PARTNERS = 'http://partners:8080';
const TABLES = ['gift_cards', 'vouchers', 'reviews', 'returns', 'coupons', 'refunds', 'invoices', 'wishlists', 'stock_holds', 'ratings', 'aliased', 'bracketed', 'grouped_first', 'grouped_second', 'sliced'];
const database = createPool('mysql://root:root@mysql:3306/shop');

for (const name of TABLES) await database.execute(`CREATE TABLE IF NOT EXISTS ${name} (id VARCHAR(36) PRIMARY KEY, sku VARCHAR(64) NOT NULL)`);

createServer((incoming, outgoing) => {
  serve(incoming, outgoing).catch((error: unknown) => answer(outgoing, 500, { error: String(error) }));
}).listen(3914, () => console.log('shop listening on 3914'));

async function serve(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
  const request = `${incoming.method} ${incoming.url}`;
  if (request === 'GET /health') return answer(outgoing, 200, {});
  if (request === 'POST /orders') return placeOrder(await skuOf(incoming), outgoing);
  answer(outgoing, 404, {});
}

async function placeOrder(sku: string, outgoing: ServerResponse): Promise<void> {
  const pickup = await post('/courier/pickups', { sku });
  if (!pickup.ok) return answer(outgoing, 503, {});
  for (const name of TABLES) await database.execute(`INSERT INTO ${name} (id, sku) VALUES (?, ?)`, [randomUUID(), sku]);
  await post('/courier/receipts', { sku });
  await post('/mail/refunds', { sku });
  await post('/mail/invoices', { sku });
  answer(outgoing, 201, {});
}

function post(path: string, body: unknown): Promise<Response> {
  return fetch(`${PARTNERS}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function skuOf(incoming: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  return (JSON.parse(Buffer.concat(chunks).toString('utf8')) as { sku: string }).sku;
}

function answer(outgoing: ServerResponse, status: number, body: unknown): void {
  outgoing.writeHead(status, { 'Content-Type': 'application/json' });
  outgoing.end(JSON.stringify(body));
}
