import type { WebSocketRouteHandle } from '../../browser/browser-api.driver';
import { parsedOrText, subjectFieldCodec, type FrameConvention } from './frame-codec';
import type { PushClient, PushedMessage } from '../push-client';

const DEFAULT_SUBJECT_FIELD = 'type';

/**
 * The socket of the page, as a push connection: the suite plays the server, so what it collects is what the
 * page sends, and what a view sends is pushed to the page. The interception outlives each document, which a test
 * reloads at will: closing a socket is no cut.
 */
export function pageSocketClient(socket: WebSocketRouteHandle, convention: FrameConvention = {}): PushClient {
  const codec = convention.codec ?? subjectFieldCodec(convention.subjectField ?? DEFAULT_SUBJECT_FIELD);
  let listening: ((message: PushedMessage) => void) | undefined;
  let heard = false;
  // The socket is the page's, opened again each scenario by the library: heard once, each frame to the last opening.
  const hear = () => {
    if (heard) return;
    heard = true;
    socket.onMessage((frame) => {
      const message = codec.read(parsedOrText(frame));
      if (message !== undefined) listening?.(message);
    });
  };
  return {
    open: async (onMessage) => {
      listening = onMessage;
      hear();
    },
    send: async (subject, body) => {
      const frame = codec.write(subject, body);
      await socket.send(typeof frame === 'string' ? frame : JSON.stringify(frame));
    },
    close: async () => {
      listening = undefined;
    },
  };
}
