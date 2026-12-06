import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { Alerts } from './alerts.ts';
import { Announcements } from './announcements.ts';
import { DocumentsStore } from './documents-store.ts';
import { ItemsStore } from './items-store.ts';
import { Live } from './live.ts';
import { answer, type BenchResponse } from './routes.ts';

const port = Number(process.env['PORT'] ?? 3930);
const items = new ItemsStore(process.env['DATABASE_URL'] ?? 'postgres://bench:bench@localhost:5439/bench');
const documents = new DocumentsStore(process.env['MONGO_URL'] ?? 'mongodb://localhost:27019/bench');
const announcements = new Announcements(process.env['BROKER_URL'] ?? 'kafka://localhost:9396', 'bench.announcements');
await announcements.connect();
const alerts = new Alerts(process.env['RABBIT_URL'] ?? 'amqp://bench:bench@localhost:5679', 'bench');
await alerts.connect();
const pricingUrl = process.env['PRICING_URL'] ?? 'http://localhost:9397';

const server = createServer((incoming, outgoing) => {
  void serve(incoming, outgoing);
});
const live = new Live(server);
server.listen(port, () => console.log(`definition-bench listening on ${port}`));

async function serve(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
  try {
    const response = await answer(
      {
        method: incoming.method ?? 'GET',
        url: new URL(incoming.url ?? '/', `http://localhost:${port}`),
        withheld: incoming.headers['x-bench-withhold'] === 'true',
        late: incoming.headers['x-bench-late'] === 'true',
        body: await jsonBodyOf(incoming),
      },
      { items, documents, announcements, alerts, live, pricingUrl },
    );
    write(outgoing, response);
  } catch (error) {
    write(outgoing, { status: 500, body: { error: String(error) } });
  }
}

async function jsonBodyOf(incoming: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text === '' ? {} : (JSON.parse(text) as Record<string, unknown>);
}

function write(outgoing: ServerResponse, response: BenchResponse): void {
  outgoing.statusCode = response.status;
  if (response.html !== undefined) {
    outgoing.setHeader('content-type', 'text/html; charset=utf-8');
    outgoing.end(response.html);
    return;
  }
  if (response.body === undefined) {
    outgoing.end();
    return;
  }
  outgoing.setHeader('content-type', 'application/json');
  outgoing.end(JSON.stringify(response.body));
}
