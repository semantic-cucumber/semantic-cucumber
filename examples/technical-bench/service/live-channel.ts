import type { ServerResponse } from 'node:http';

/** A stream of Server-Sent Events the service pushes to, and can cut, for every client attached. */
export class LiveChannel {
  private readonly streams = new Set<ServerResponse>();

  attach(stream: ServerResponse): void {
    stream.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    stream.write(': open\n\n');
    this.streams.add(stream);
    stream.on('close', () => this.streams.delete(stream));
  }

  push(subject: string, body: unknown): void {
    for (const stream of this.streams) stream.write(`event: ${subject}\ndata: ${JSON.stringify(body)}\n\n`);
  }

  cut(): void {
    for (const stream of this.streams) stream.end();
    this.streams.clear();
  }
}
