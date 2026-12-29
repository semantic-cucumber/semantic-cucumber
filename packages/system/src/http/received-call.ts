import type { RecordedRequest } from './external-api.driver';

// A symbol key types the calls of an operation without a member an editor would suggest.
export declare const CALL_COMPARED: unique symbol;

export interface ComparedAsCall<Call> {
  readonly [CALL_COMPARED]: Call;
}

/**
 * A call an operation received, as a check compares it. Its parts stay apart: merged flat, a route parameter
 * and a query parameter of one name would need a collision rule nobody reads.
 */
export interface ReceivedCall<RouteName extends string = string, QueryName extends string = string> {
  /** The route parameters, decoded, as text: as in the URL, `"007"` and `7` are two identifiers. */
  readonly params: Readonly<Record<RouteName, string>>;
  /** The declared query parameters the call carries, as text. */
  readonly query: Readonly<Partial<Record<QueryName, string>>>;
  readonly body: unknown;
  /** The call as recorded: its headers, its exact text (`bodyText`). */
  readonly request: RecordedRequest;
}

// The body is read through the request: a body announced as JSON that is not fails only the check that reads it.
export function receivedCall<RouteName extends string, QueryName extends string>(
  request: RecordedRequest,
  params: Readonly<Record<RouteName, string>>,
  query: Readonly<Partial<Record<QueryName, string>>>,
): ReceivedCall<RouteName, QueryName> {
  return Object.defineProperty({ params, query, request }, 'body', {
    enumerable: true,
    get: () => request.body,
  }) as ReceivedCall<RouteName, QueryName>;
}
