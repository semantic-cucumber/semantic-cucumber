/**
 * A pushed message, as the project's client hands it over: split in two by the client itself.
 *
 * Neither field is on the wire. Each application pushes in its own format; its client knows it,
 * and answers two questions about every message it receives: what is it called, and what else
 * does it carry. With socket.io, the event name and its data; with a JSON frame, the frame's own
 * name field (`type`, `event`…) and the rest of the frame; with SSE, `event:` and `data:`; with a
 * channel that pushes a single kind unnamed, a constant the client picks.
 */
export interface PushedMessage {
  /** What the message is called: the views sort the connection's messages by it. */
  readonly subject: string;

  /** What the client set beside the name; a phrase receives it, typed by `message<T>(subject)`. */
  readonly body: unknown;
}

/**
 * A port because socket.io, native WebSocket and SSE share neither API nor protocol: the project supplies rooms, auth,
 * URL and technology, and the library only ever sees "a connection yields messages by subject", never a project's
 * event or room.
 */
export interface PushClient {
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
