import { request, type ClientRequest } from 'node:http';

import type { Adapters } from '@semantic-cucumber/system/adapters';

/**
 * A push client written by a project, as the adapter API allows: it reads the service's stream of Server-Sent Events
 * with `node:http` alone, one `event:` and one `data:` line per message, which is all this service pushes.
 */
export class LineStreamClient implements Adapters.PushClient {
  private connection: ClientRequest | undefined;

  constructor(private readonly url: string) {}

  open(onMessage: (message: Adapters.PushedMessage) => void, onClosed?: (reason: string) => void): Promise<void> {
    return new Promise((opened, refused) => {
      this.connection = request(this.url, { headers: { accept: 'text/event-stream' } }, (response) => {
        if (response.statusCode !== 200) {
          refused(new Error(`The live channel ${this.url} refused the connection (${response.statusCode}).`));
          return;
        }
        let subject = 'message';
        let pending = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          const lines = (pending + chunk).split('\n');
          pending = lines.pop() ?? '';
          for (const line of lines) {
            if (line.startsWith('event:')) subject = line.slice('event:'.length).trim();
            if (line.startsWith('data:')) onMessage({ subject, body: JSON.parse(line.slice('data:'.length)) });
          }
        });
        response.on('end', () => onClosed?.(`The live channel ${this.url} closed: the server ended the stream.`));
        opened();
      });
      this.connection.on('error', (error) => refused(error));
      this.connection.end();
    });
  }

  async close(): Promise<void> {
    this.connection?.destroy();
  }
}
