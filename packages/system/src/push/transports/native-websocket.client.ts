import { parsedOrText, subjectFieldCodec } from './frame-codec';
import type { WebSocketPush } from './push-transports';
import type { PushClient } from '../push-client';
import { connectionRefused } from '../channel-not-observed';

const DEFAULT_SUBJECT_FIELD = 'type';

/** The client the library provides for a native WebSocket, on Node's own `WebSocket`. */
export function nativeWebSocketClient(url: string, options: Omit<WebSocketPush, 'url'> = {}): PushClient {
  const codec = options.codec ?? subjectFieldCodec(options.subjectField ?? DEFAULT_SUBJECT_FIELD);
  let socket: WebSocket | undefined;

  return {
    open: (onMessage, onClosed) =>
      new Promise<void>((resolve, reject) => {
        // Node's WebSocket takes headers besides protocols, which a browser's does not.
        const init = { protocols: [...(options.protocols ?? [])], headers: { ...options.headers } } as unknown as string[];
        const opened = new WebSocket(url, init);
        socket = opened;
        opened.addEventListener('message', (event) => {
          const message = codec.read(parsedOrText(String(event.data)));
          if (message !== undefined) onMessage(message);
        });
        opened.addEventListener(
          'open',
          () => {
            opened.addEventListener('close', (event) => onClosed?.(`The push channel ${url} closed (code ${event.code}).`), { once: true });
            resolve();
          },
          { once: true },
        );
        opened.addEventListener('error', () => reject(connectionRefused(`The push channel ${url} refused the connection.`)), { once: true });
      }),
    send: async (subject, body) => {
      const frame = codec.write(subject, body);
      socket?.send(typeof frame === 'string' ? frame : JSON.stringify(frame));
    },
    close: async () => socket?.close(),
  };
}
