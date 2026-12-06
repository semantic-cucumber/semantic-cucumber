/**
 * Shared by the producer and consumer instrumentations: both put/read the same body on
 * the wire, so a single decoder keeps one presumed envelope convention.
 */

/** A trace is a file, not a dump. */
const MAX_BODY_LENGTH = 4096;

export interface DecodedMessage {
  /** Event type when the body follows the `{ type, payload }` envelope — used as label. */
  readonly type?: string;
  readonly body?: string;
}

export function cap(text: string): string {
  return text.length > MAX_BODY_LENGTH ? `${text.slice(0, MAX_BODY_LENGTH)}…` : text;
}

/** Only presumes "probably JSON": no envelope knowledge is imposed on the project. */
export function decodeMessage(message: unknown): DecodedMessage {
  try {
    const text = Buffer.isBuffer(message)
      ? message.toString('utf8')
      : typeof message === 'string'
        ? message
        : undefined;
    if (text === undefined) return {};
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { body: cap(text) };
    }
    const type =
      parsed !== null &&
      typeof parsed === 'object' &&
      typeof (parsed as { type?: unknown }).type === 'string'
        ? (parsed as { type: string }).type
        : undefined;
    return { type, body: cap(JSON.stringify(parsed)) };
  } catch {
    return {};
  }
}
