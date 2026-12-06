import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';

import { Server as SocketIoServer } from 'socket.io';
import { WebSocketServer } from 'ws';

import {
  BEARER_PROTOCOL,
  customerOfAuthorization,
  customerOfProtocols,
  LIVE_EVENTS_PATH,
  LIVE_PATH,
  LIVE_SOCKET_IO_PATH,
  mutedFrame,
  mutedOrderOf,
  namedEventOf,
  offeredProtocolsOf,
  orderIdOf,
  serverSentEventOf,
  type LiveAudience,
} from './live-channel.ts';

/** Opens `/live` on the service's HTTP server: a customer's token in, their parcels' news out, and a parcel muted on request. */
export function openLiveChannel(server: Server, audience: LiveAudience, secret: string): void {
  const sockets = new WebSocketServer({ noServer: true, handleProtocols: () => BEARER_PROTOCOL });

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    // socket.io answers its own upgrades.
    if (path.startsWith(`${LIVE_SOCKET_IO_PATH}/`)) return;
    if (path !== LIVE_PATH) return refuse(socket, '404 Not Found');
    const customer = customerOfProtocols(offeredProtocolsOf(request.headers['sec-websocket-protocol']), secret);
    if (customer === undefined) return refuse(socket, '401 Unauthorized');

    sockets.handleUpgrade(request, socket, head, (connection) => {
      const leave = audience.join(customer, connection);
      connection.on('close', leave);
      connection.on('message', (data) => {
        const orderId = mutedOrderOf(String(data));
        if (orderId === undefined) return;
        audience.mute(connection, orderId);
        connection.send(mutedFrame(orderId));
      });
    });
  });
}

/** Serves `/live/events`: a customer's token in the Authorization header, their parcels' news out as a stream. */
export function liveEvents(audience: LiveAudience, secret: string): (incoming: IncomingMessage, outgoing: ServerResponse) => boolean {
  return (incoming, outgoing) => {
    if (incoming.method !== 'GET' || new URL(incoming.url ?? '/', 'http://localhost').pathname !== LIVE_EVENTS_PATH) return false;
    const customer = customerOfAuthorization(incoming.headers.authorization, secret);
    if (customer === undefined) {
      outgoing.writeHead(401).end();
      return true;
    }
    outgoing.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    // A comment line: the client knows the stream is open before any news.
    outgoing.write(': open\n\n');
    const leave = audience.join(customer, { send: (frame) => outgoing.write(serverSentEventOf(frame)) });
    incoming.on('close', leave);
    return true;
  };
}

/** Opens the channel over socket.io, at its default path: each news an event of its name, `mute` answered with `muted`. */
export function openLiveSocketIo(server: Server, audience: LiveAudience, secret: string): SocketIoServer {
  // WebSocket only: polling would go through the JSON routes. The /live upgrades are another server's.
  const io = new SocketIoServer(server, { path: LIVE_SOCKET_IO_PATH, transports: ['websocket'], destroyUpgrade: false });
  io.use((socket, next) => {
    const customer = customerOfAuthorization(socket.handshake.headers.authorization, secret);
    if (customer === undefined) return next(new Error('401 Unauthorized'));
    socket.data.customer = customer;
    next();
  });
  io.on('connection', (socket) => {
    const connection = {
      send: (frame: string) => {
        const { name, data } = namedEventOf(frame);
        socket.emit(name, data);
      },
    };
    socket.on('disconnect', audience.join(socket.data.customer as string, connection));
    socket.on('mute', (request: unknown) => {
      const orderId = orderIdOf(request);
      if (orderId === undefined) return;
      audience.mute(connection, orderId);
      socket.emit('muted', { orderId });
    });
  });
  return io;
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
