import { createServer, type Server } from 'node:http';

/** Listens on `port`, else on the next free one, `attempts` times, then where the system says. */
export function listenFrom(server: Server, port: number, attempts: number, onListening: (port: number) => void): void {
  const next = (): void => listenFrom(server, attempts > 1 ? port + 1 : 0, attempts - 1, onListening);
  if (port === 0) {
    listenOn(server, 0, '127.0.0.1', (used) => holdTheOtherLoopback(server, used, () => onListening(used), () => onListening(used)), (error) => {
      throw error;
    });
    return;
  }
  holdTheOtherLoopback(
    server,
    port,
    (twin) =>
      listenOn(server, port, '127.0.0.1', onListening, (error) => {
        twin?.close();
        if (error.code !== 'EADDRINUSE') throw error;
        next();
      }),
    next,
  );
}

/**
 * A browser may read `localhost` as `::1`: left free there, the port could be taken by another account, whose program
 * would receive the pages' requests and their right. Held without a twin on a machine that has no IPv6.
 */
function holdTheOtherLoopback(server: Server, port: number, held: (twin: Server | undefined) => void, taken: () => void): void {
  const twin = createServer((request, response) => void server.emit('request', request, response));
  listenOn(
    twin,
    port,
    '::1',
    () => {
      server.once('close', () => {
        twin.close();
        twin.closeAllConnections();
      });
      held(twin);
    },
    (error) => (error.code === 'EADDRINUSE' ? taken() : held(undefined)),
  );
}

function listenOn(server: Server, port: number, host: string, listening: (port: number) => void, failed: (error: NodeJS.ErrnoException) => void): void {
  // Each attempt removes its own listeners: a failed one's would otherwise fire on the next one's success.
  const succeeded = (): void => {
    server.off('error', refused);
    const address = server.address();
    listening(typeof address === 'object' && address !== null ? address.port : port);
  };
  const refused = (error: NodeJS.ErrnoException): void => {
    server.off('listening', succeeded);
    failed(error);
  };
  server.once('error', refused);
  server.once('listening', succeeded);
  server.listen(port, host);
}
