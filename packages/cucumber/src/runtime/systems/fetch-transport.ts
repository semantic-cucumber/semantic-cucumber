import type { HttpResponseHeaders } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { isJsonMediaType, isTextMediaType, describedUnreadable, jsonOrText, mediaTypeOf } from '@semantic-cucumber/system/internal';

export { mediaTypeOf };

const SHOWN_START = 120;

/** The transport the library builds from `back({ baseUrl })`: fetch, the body encoded and read by its type. */
export function fetchTransport(baseUrl: string): Adapters.SendRequest {
  return async (request) => {
    const { body, contentType } = encodedBody(request);
    const response = await fetch(`${baseUrl}${request.path}${request.query ?? ''}`, {
      method: request.method,
      redirect: request.followRedirects === true ? 'follow' : 'manual',
      headers: { ...(contentType === undefined ? {} : { 'Content-Type': contentType }), ...request.headers },
      ...(body === undefined ? {} : { body }),
    });
    return { status: response.status, headers: headersOf(response.headers), body: await bodyOf(request, response) };
  };
}

/** A string is refused without its Content-Type: JSON serialized by hand would be encoded twice. */
function encodedBody(request: Adapters.OutgoingHttpRequest): { body?: BodyInit; contentType?: string } {
  const body = request.body;
  if (body === undefined) return {};
  if (isSentAsIs(body)) return { body };
  if (typeof body === 'string') {
    if (headerOf(request.headers, 'content-type') === undefined) throw alreadySerializedBody(request);
    return { body };
  }
  return { body: JSON.stringify(body), contentType: 'application/json' };
}

// fetch encodes these itself, the multipart boundary included.
function isSentAsIs(body: unknown): body is BodyInit {
  return body instanceof FormData || body instanceof URLSearchParams || body instanceof Blob || body instanceof Uint8Array || body instanceof ArrayBuffer;
}

function headersOf(headers: Headers): HttpResponseHeaders {
  const read: Record<string, string | readonly string[]> = {};
  headers.forEach((value, name) => {
    if (name !== 'set-cookie') read[name] = value;
  });
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) read['set-cookie'] = cookies;
  return read;
}

async function bodyOf(request: Adapters.OutgoingHttpRequest, response: Response): Promise<unknown> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0) return undefined;
  const type = mediaTypeOf(response.headers.get('content-type') ?? undefined);
  if (type === undefined) return jsonOrText(utf8(bytes));
  if (isJsonMediaType(type)) return parsedJson(request, type, utf8(bytes));
  if (isTextMediaType(type)) return utf8(bytes);
  return bytes;
}

function parsedJson(request: Adapters.OutgoingHttpRequest, type: string, text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw notJson(request, type, text, error);
  }
}

function utf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function headerOf(headers: Readonly<Record<string, string>>, name: string): string | undefined {
  return Object.entries(headers).find(([candidate]) => candidate.toLowerCase() === name)?.[1];
}

function alreadySerializedBody(request: Adapters.OutgoingHttpRequest): Error {
  return new Error(
    `The body of ${request.method} ${request.path} is a string: pass the object itself, ` +
      'the default HTTP transport serializes it to JSON. For a text body, give the call its Content-Type: ' +
      "http.call({ body, headers: { 'Content-Type': 'text/csv' } }).",
  );
}

function notJson(request: Adapters.OutgoingHttpRequest, type: string, received: string, error: unknown): Error {
  return new Error(`${request.method} ${request.path} answered ${type}, but its body is not JSON. ${describedUnreadable(received, SHOWN_START, error)}`);
}

