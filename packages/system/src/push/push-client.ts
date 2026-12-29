import type { Adapters } from '../adapters';
export interface PushedMessageShape {
  /** What the message is called: the views sort the connection's messages by it. */
  readonly subject: string;

  /** What the client set beside the name; a phrase receives it, typed by `pushMessage<T>(subject)`. */
  readonly body: unknown;
}

export type PushedMessage = Adapters.PushedMessage;

export interface PushClientShape {
  /**
   * Connecting, authenticating and joining the project's channels all happen inside `open`.
   *
   * `onClosed` is called when the connection ends after opening, with a sentence that names the channel and the
   * cause: unreported, a dropped channel reads as a silence, and every absence of a push passes.
   */
  open(onMessage: (message: PushedMessage) => void, onClosed?: (reason: string) => void): Promise<void>;

  close(): Promise<void>;

  /**
   * Sends a message to the server on the open connection, named as the client names what it receives:
   * a socket.io `emit`, a JSON frame carrying the subject in its own field.
   *
   * Optional: a client that only observes never needs it. A view reaches it through its `driver`.
   */
  send?(subject: string, body: unknown): Promise<void>;
}

export type PushClient = Adapters.PushClient;
