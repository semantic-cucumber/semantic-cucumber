import { loadOptional } from '../../drivers/interop';
import type { PushClient } from '../push-client';
import type { SocketIoAuth, SocketIoPush } from './push-transports';
import { connectionRefused } from '../channel-not-observed';

/** What the library uses of a `socket.io-client` socket. */
interface SocketIoSocket {
  once(event: 'connect', listener: () => void): unknown;
  once(event: 'connect_error', listener: (error: Error) => void): unknown;
  once(event: 'disconnect', listener: (reason: string) => void): unknown;
  onAny(listener: (event: string, ...args: unknown[]) => void): unknown;
  emit(event: string, ...args: unknown[]): unknown;
  disconnect(): unknown;
}

interface SocketIoModule {
  io(url: string, options: Record<string, unknown>): SocketIoSocket;
}

/**
 * The client the library provides for socket.io. `socket.io-client` is not a dependency of the library:
 * the project installs it, of the major of its server, and it is loaded on first use. The event is the subject;
 * `send` emits.
 */
export function socketIoClient(url: string, options: Omit<SocketIoPush, 'url'> = {}): PushClient {
  let socket: SocketIoSocket | undefined;

  return {
    open: async (onMessage, onClosed) => {
      const { io } = await loadOptional<SocketIoModule>('socket.io-client', 'io', 'npm i -D socket.io-client');
      const auth = await authOf(url, options.auth);
      // WebSocket only, without reconnecting: a channel that drops must fail the run, not resume and miss pushes.
      const opened = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { ...options.headers }, ...(auth === undefined ? {} : { auth }) });
      socket = opened;
      opened.onAny((event, ...args) => onMessage({ subject: event, body: args.length === 1 ? args[0] : args }));
      await new Promise<void>((resolve, reject) => {
        opened.once('connect', () => {
          opened.once('disconnect', (reason) => onClosed?.(`The push channel ${url} closed (${reason}).`));
          resolve();
        });
        opened.once('connect_error', (error) => reject(connectionRefused(`The push channel ${url} refused the connection (${error.message}).`)));
      });
    },
    send: async (subject, body) => {
      socket?.emit(subject, body);
    },
    close: async () => {
      socket?.disconnect();
    },
  };
}

async function authOf(url: string, auth: SocketIoAuth | undefined): Promise<Readonly<Record<string, unknown>> | undefined> {
  if (typeof auth !== 'function') return auth;
  try {
    return await auth();
  } catch (error) {
    throw connectionRefused(`The push channel ${url} could not get its auth (${error instanceof Error ? error.message : String(error)}).`);
  }
}
