import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { createPool } from 'mysql2/promise';

const PARTNERS = 'http://partners:8080';
const database = createPool('mysql://root:root@mysql:3306/shop');

// Created by the service: Docker Desktop cannot mount a file of every folder a repository is cloned in.
for (const name of ['orders', 'cart_lines']) {
  await database.execute(`CREATE TABLE IF NOT EXISTS ${name} (id VARCHAR(36) PRIMARY KEY, sku VARCHAR(64) NOT NULL, quantity INT NOT NULL)`);
}

interface Line {
  readonly sku: string;
  readonly quantity: number;
}

createServer((incoming, outgoing) => {
  serve(incoming, outgoing).catch((error: unknown) => answer(outgoing, 500, { error: String(error) }));
}).listen(3912, () => console.log('shop listening on 3912'));

async function serve(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
  const request = `${incoming.method} ${incoming.url}`;
  if (request === 'GET /health') return answer(outgoing, 200, {});
  if (request === 'POST /orders') return placeOrder(await lineOf(incoming), outgoing);
  if (request === 'POST /cart') return keepInCart(await lineOf(incoming), outgoing);
  answer(outgoing, 404, {});
}

async function placeOrder(line: Line, outgoing: ServerResponse): Promise<void> {
  await fetch(`${PARTNERS}/warehouse/stock/${line.sku}`);
  const reservation = await post('/warehouse/reservations', line);
  if (!reservation.ok) return answer(outgoing, 503, {});
  await database.execute('INSERT INTO orders (id, sku, quantity) VALUES (?, ?, ?)', [randomUUID(), line.sku, line.quantity]);
  await post('/mailer/v1/messages', line);
  answer(outgoing, 201, {});
}

async function keepInCart(line: Line, outgoing: ServerResponse): Promise<void> {
  await database.execute('INSERT INTO cart_lines (id, sku, quantity) VALUES (?, ?, ?)', [randomUUID(), line.sku, line.quantity]);
  answer(outgoing, 201, {});
}

function post(path: string, body: unknown): Promise<Response> {
  return fetch(`${PARTNERS}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function lineOf(incoming: IncomingMessage): Promise<Line> {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Line;
}

function answer(outgoing: ServerResponse, status: number, body: unknown): void {
  outgoing.writeHead(status, { 'Content-Type': 'application/json' });
  outgoing.end(JSON.stringify(body));
}
