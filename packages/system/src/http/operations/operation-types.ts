import type { ExternalApiDriver } from '../external-api.driver';
import type { SemanticFamily } from '../../core/system';

/** Resolved on use, never at mount. */
export type StubsResolver = () => ExternalApiDriver;

/**
 * `'/orders/:orderId/items/:itemId/returns'` gives `'orderId' | 'itemId'`, so the compiler refuses a typo: a project once
 * wrote `orderID` where the declaration said `orderId`, two names for one thing nothing could reconcile.
 */
export type PathParams<P extends string> = P extends `${string}:${infer AfterColon}`
  ? AfterColon extends `${NameStart}${string}`
    ? LeadingName<AfterColon> extends [infer Name extends string, infer Rest extends string]
      ? Name | PathParams<Rest>
      : never
    : PathParams<AfterColon>
  : never;

// The names `route-template` reads at run time: a type that ends one elsewhere refuses the name the mock answers to.
type Letter = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm' | 'n' | 'o' | 'p' | 'q' | 'r' | 's' | 't' | 'u' | 'v' | 'w' | 'x' | 'y' | 'z';
type NameStart = Letter | Uppercase<Letter> | '_';
type NameCharacter = NameStart | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

type LeadingName<Text extends string, Name extends string = ''> = Text extends `${infer First}${infer Rest}`
  ? First extends NameCharacter
    ? LeadingName<Rest, `${Name}${First}`>
    : [Name, Text]
  : [Name, ''];

export type ParamsOf<D> = D extends { readonly match: { readonly path: infer P extends string } }
  ? D extends { readonly query: readonly (infer Q extends string)[] }
    ? PathParams<P> | Q
    : PathParams<P>
  : never;

export type QueryNamesOf<D> = D extends { readonly query: readonly (infer Q extends string)[] } ? Q : never;

/** The type of the declared base response; `unknown` without one, which leaves every existing declaration as it was. */
import type { ServedFile } from '../served-file';

export type ResponseOf<D> = D extends { readonly response: infer R } ? R : unknown;

/** A success's body: the response itself, or built on `prev`, the one already placed for the resource or else the base. */
export type ResponseBuilder<R> = R | ((prev: R) => R);

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface OperationMatch {
  readonly method: HttpMethod;
  /** `/orders/:orderId/items`. */
  readonly path: string;
  /**
   * Declarative, never a predicate: a function would be invisible to the analysis and untranslatable into a mock,
   * while this both recognises the call and simulates it. `matches` asks that at least one element of the body carry
   * these values; `ValueIs.oneOf(a, b)` accepts one of several (`{ carrier: ValueIs.oneOf(a, b) }`), so one business
   * concept can cover several technical values and stay one operation.
   */
  readonly body?: { readonly matches: readonly Record<string, unknown>[] };
  /**
   * Without it, an application that stopped sending its token would stay green; with it, the call finds no mock. Only
   * a placing constraint: a received call is still recognised by route and body, so the diagnostic shows it.
   */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * Declare query parameters in the operation's `query`, beside `match`. Placed here they would be ignored, every
   * call would read none, and a `.not.requested` filtered by query would pass. Typed `never` because the generic of
   * `Operation.query` lets an unknown key through.
   */
  readonly query?: never;
}

export interface StubbedResponse {
  readonly status: number;
  readonly body?: unknown;
  readonly file?: ServedFile;
  /**
   * WireMock priority, 1 by default — the highest: a scenario's stub wins over the decor, whose
   * mappings default to WireMock's 5. At equal priority, WireMock answers with the most recent.
   */
  readonly priority?: number;
}

export interface OperationDefinition {
  /** In business terms: "Grant a permanent access". */
  readonly description: string;
  readonly match: OperationMatch;
  /** Path parameters come from its shape; query parameters must be declared, a query string having no template. */
  readonly query?: readonly string[];
  /** The baseline mock that already serves it, if any. */
  readonly stub?: string;
  /**
   * The base response: what a `succeedsWith()` without body serves, and what `prev` and `merges` build on the first time.
   * A typed constant (`response: PLACED_ORDER`) gives the operation its response type; an inline literal would be
   * read as constant as the declaration is.
   */
  readonly response?: unknown;
}

export interface BodyConstraint {
  /** Array order ignored. */
  readonly equals?: Record<string, unknown>;
  readonly matches?: readonly Record<string, unknown>[];
}

/** Its call is an observable effect, which the report flags if no sentence measures it. */
export interface CommandDeclaration<Params extends string = string, QueryNames extends string = never, Response = unknown> {
  readonly kind: 'command';
  readonly definition: OperationDefinition;
  /** Carried by the type only. */
  readonly params?: Params;
  readonly queryNames?: QueryNames;
  readonly responseBody?: Response;
}

/** Its call is a runtime dependency, not an effect of the scenario. */
export interface QueryDeclaration<Params extends string = string, QueryNames extends string = never, Response = unknown> {
  readonly kind: 'query';
  readonly definition: OperationDefinition;
  /** Carried by the type only. */
  readonly params?: Params;
  readonly queryNames?: QueryNames;
  readonly responseBody?: Response;
}

export type OperationDeclaration<Params extends string = string> =
  | CommandDeclaration<Params, string, any>
  | QueryDeclaration<Params, string, any>;

/** What leaves the application through an operation: a call to an external API, or a message such as a mail. */
export type OutboundFamily = Extract<SemanticFamily, 'call' | 'message'>;

export type OperationDeclarations = Record<string, OperationDeclaration<string>>;

/** A system of operations, written once: its identity and the operations it serves. */
export interface SystemDeclaration<T extends OperationDeclarations> {
  readonly name: string;
  readonly backend?: string;
  readonly operations: T;
}

/** The body a success of this status is given: the response of the operation where the status carries it. */
export type AnswerBody<Status extends number, Response> = Status extends 204 | 205 ? never : Status extends 200 | 201 | 203 | 206 ? Response : unknown;
