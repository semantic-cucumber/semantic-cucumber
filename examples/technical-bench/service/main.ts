import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { AuditListener } from './audit-listener.ts';
import { CalibrationListener } from './calibration-listener.ts';
import { LiveChannel } from './live-channel.ts';
import { ReadingPublisher } from './reading-publisher.ts';
import { answer, API_KEY_PARAMETER, type BenchContext, type BenchResponse } from './routes.ts';

const port = Number(process.env['PORT'] ?? 3910);
const readings = new ReadingPublisher(process.env['BROKER_URL'] ?? 'kafka://localhost:9196', 'bench.readings');
await readings.connect();
await new CalibrationListener(process.env['BROKER_URL'] ?? 'kafka://localhost:9196', 'bench.calibrations', 'bench.calibrated').start();
await new AuditListener(process.env['AUDIT_BROKER_URL'] ?? 'kafka://localhost:9195').start();
const live = new LiveChannel();
let refusingNextLiveConnection = false;
const context: BenchContext = {
  apiKey: process.env['API_KEY'] ?? 'bench-key',
  publishReading: (reading) => readings.publish(reading),
  pushAlert: (alert) => live.push('alert', alert),
  cutLiveChannel: () => live.cut(),
  refuseNextLiveConnection: () => {
    refusingNextLiveConnection = true;
  },
  partners: {
    catalog: process.env['CATALOG_URL'] ?? 'http://localhost:9197',
    payments: process.env['PAYMENTS_URL'] ?? 'http://localhost:9197',
    carrier: process.env['CARRIER_URL'] ?? 'http://localhost:9198',
  },
};

createServer((incoming, outgoing) => {
  void serve(incoming, outgoing);
}).listen(port, () => console.log(`technical-bench listening on ${port}`));

async function serve(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
  const url = new URL(incoming.url ?? '/', `http://localhost:${port}`);
  if (incoming.method === 'GET' && url.pathname === '/live' && url.searchParams.get(API_KEY_PARAMETER) === context.apiKey) {
    if (refusingNextLiveConnection) {
      refusingNextLiveConnection = false;
      outgoing.writeHead(401).end();
      return;
    }
    live.attach(outgoing);
    return;
  }
  try {
    const response = await answer(
      {
        method: incoming.method ?? 'GET',
        url,
        headers: incoming.headers,
        body: await bodyOf(incoming),
      },
      context,
    );
    write(outgoing, response);
  } catch (error) {
    write(outgoing, { status: 500, body: String(error) });
  }
}

async function bodyOf(incoming: IncomingMessage): Promise<Buffer<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function write(outgoing: ServerResponse, response: BenchResponse): void {
  for (const [name, value] of Object.entries(response.headers ?? {})) outgoing.setHeader(name, value);
  outgoing.statusCode = response.status;
  outgoing.end(response.body);
}
