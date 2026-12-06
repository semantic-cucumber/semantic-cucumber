import { parsedOrText, subjectFieldCodec, type FrameCodec } from './frame-codec';
import type { ServerSentEventsPush } from './push-transports';
import type { PushedMessage, PushClient } from '../push-client';
import { connectionRefused } from '../channel-not-observed';

/** One event of the stream: its `event:` name, absent when the server gave none, and its `data:` lines joined. */
export interface ServerSentEvent {
  readonly event?: string;
  readonly data: string;
}

/**
 * The client the library provides for a stream of Server-Sent Events, read by `fetch`. The stream goes
 * one way: the client has no `send`, so a view that sends fails and says so.
 */
export function serverSentEventsClient(url: string, options: Omit<ServerSentEventsPush, 'url'> = {}): PushClient {
  const messageOf = messageReader(options);
  let aborting: AbortController | undefined;

  return {
    open: async (onMessage, onClosed) => {
      aborting = new AbortController();
      const response = await fetch(url, { headers: { accept: 'text/event-stream', ...options.headers }, signal: aborting.signal }).catch(() => undefined);
      if (response === undefined) throw new Error(`The push channel ${url} refused the connection.`);
      // An answer of the server, a 401 for one, is its refusal: no answer at all is a setup to fix, and fails the scenario.
      if (!response.ok || response.body === null) throw connectionRefused(`The push channel ${url} refused the connection (${response.status}).`);
      const contentType = response.headers.get('content-type') ?? 'no content type';
      if (!contentType.startsWith('text/event-stream')) {
        aborting.abort();
        throw new Error(`${url} answers no stream of Server-Sent Events (${contentType.split(';')[0]}). A socket.io server is declared withPush('socket.io', { url }).`);
      }
      // Read on after `open` returns: the stream lasts the whole run, until `close` aborts it.
      void readEvents(response.body, (event) => {
        const message = messageOf(event);
        if (message !== undefined) onMessage(message);
      }).then(
        () => onClosed?.(`The push channel ${url} closed: the server ended the stream.`),
        (error: unknown) => onClosed?.(`The push channel ${url} closed (${error instanceof Error ? error.message : String(error)}).`),
      );
    },
    close: async () => aborting?.abort(),
  };
}

/** The event's name is the subject, as the standard has it; a project that names its messages in the data says so. */
function messageReader(options: Omit<ServerSentEventsPush, 'url'>): (event: ServerSentEvent) => PushedMessage | undefined {
  const codec: FrameCodec | undefined = options.codec ?? (options.subjectField === undefined ? undefined : subjectFieldCodec(options.subjectField));
  if (codec !== undefined) return (event) => codec.read(parsedOrText(event.data));
  return (event) => ({ subject: event.event ?? 'message', body: parsedOrText(event.data) });
}

async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (event: ServerSentEvent) => void): Promise<void> {
  const parser = new ServerSentEventParser();
  const decoder = new TextDecoder();
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    parser.push(decoder.decode(chunk, { stream: true })).forEach(onEvent);
  }
}

/** Cuts the text of a stream into events, whatever the chunks it arrives in. */
class ServerSentEventParser {
  private pending = '';
  private event: string | undefined;
  private data: string[] = [];

  push(text: string): ServerSentEvent[] {
    this.pending += text;
    // A CR ending the chunk may be the first half of a CRLF: read as a line end now, its LF would end the event.
    const held = this.pending.endsWith('\r') ? '\r' : '';
    const lines = (held === '' ? this.pending : this.pending.slice(0, -1)).split(/\r\n|\r|\n/);
    this.pending = (lines.pop() ?? '') + held;
    return lines.flatMap((line) => this.read(line));
  }

  private read(line: string): ServerSentEvent[] {
    if (line === '') return this.dispatch();
    if (line.startsWith(':')) return [];
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') this.event = value;
    if (field === 'data') this.data.push(value);
    return [];
  }

  private dispatch(): ServerSentEvent[] {
    const dispatched = this.data.length === 0 ? [] : [{ ...(this.event === undefined ? {} : { event: this.event }), data: this.data.join('\n') }];
    this.event = undefined;
    this.data = [];
    return dispatched;
  }
}
