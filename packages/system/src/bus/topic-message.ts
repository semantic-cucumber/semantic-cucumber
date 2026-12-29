import type { BusMessage } from './clients/message-bus-client';
import { describedUnreadable } from '../core/unreadable-text';

const SHOWN_START = 80;

/**
 * A bus message as a view reads it: the bytes the engine delivered, and the readings a decode needs.
 *
 * The readings live here, not in the port: every third-party engine would otherwise write its own.
 */
export class TopicMessage {
  /** The real topic, prefix included. */
  readonly topic: string;
  /** The value, byte for byte: what a decoder of another format (Avro, Protobuf) reads. */
  readonly value: Uint8Array;
  readonly key: Uint8Array | null;
  readonly headers: Readonly<Record<string, string>>;

  /** @internal */
  static of(message: BusMessage): TopicMessage {
    return new TopicMessage(message);
  }

  private constructor(message: BusMessage) {
    this.topic = message.topic;
    this.value = message.value;
    this.key = message.key;
    this.headers = message.headers ?? {};
  }

  /** The value as UTF-8 text. */
  text(): string {
    return utf8(this.value);
  }

  /** The value parsed as JSON; a value that is not JSON fails. */
  json<T = unknown>(): T {
    const text = this.text();
    try {
      return JSON.parse(text) as T;
    } catch (error) {
      throw notJson(this.topic, text, error);
    }
  }

  /** The key as UTF-8 text, or null when the message has none. */
  keyText(): string | null {
    return this.key === null ? null : utf8(this.key);
  }
}

function utf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function notJson(topic: string, received: string, error: unknown): Error {
  return new Error(
    `A message received on "${topic}" is not JSON. ${describedUnreadable(received, SHOWN_START, error)} ` +
      `A topic that carries another format reads it in its decode, from message.value: topic('…', (message) => …).`,
  );
}
