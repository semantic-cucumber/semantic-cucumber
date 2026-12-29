import { describedUnreadable } from '../core/unreadable-text';

/** `application/json; charset=utf-8` → `application/json`. */
export function mediaTypeOf(contentType: string | undefined): string | undefined {
  const type = contentType?.split(';')[0]?.trim().toLowerCase();
  return type === undefined || type === '' ? undefined : type;
}

export function isJsonMediaType(type: string): boolean {
  return type === 'application/json' || type.endsWith('+json');
}

export function isTextMediaType(type: string): boolean {
  return type.startsWith('text/') || type === 'application/xml' || type.endsWith('+xml');
}

/**
 * The one rule a body is read by: JSON under a JSON type, text under another declared type, and without a
 * known type JSON when it parses, text otherwise — the rule of a DocString. An empty body is `undefined`.
 */
export function decodeBody(text: string, contentType?: string): unknown {
  if (text === '') return undefined;
  const type = mediaTypeOf(contentType);
  if (type === undefined) return jsonOrText(text);
  if (isJsonMediaType(type)) return announcedJson(text, type);
  return text;
}

export function jsonOrText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

const SHOWN_START = 120;

// A body announced as JSON that does not parse is not text to compare: the service sent other than it said.
function announcedJson(text: string, type: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`The body is announced as ${type}, but it is not JSON. ${describedUnreadable(text, SHOWN_START, error)}`);
  }
}
