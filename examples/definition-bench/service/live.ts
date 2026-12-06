import type { Server } from 'node:http';

import { WebSocketServer } from 'ws';

/** The live channel a client opens on `/live`: each frame names its kind in `type`, the rest is its body. */
export class Live {
  private readonly sockets: WebSocketServer;

  constructor(server: Server) {
    this.sockets = new WebSocketServer({ server, path: '/live' });
  }

  broadcast(frame: { readonly type: string } & Record<string, unknown>): void {
    const text = JSON.stringify(frame);
    for (const socket of this.sockets.clients) socket.send(text);
  }
}
