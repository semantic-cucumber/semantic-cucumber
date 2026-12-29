import type { ServedFileFacts } from '@semantic-cucumber/system';
import type { PlainRow, SentToService } from '@semantic-cucumber/system/internal';

export type StepPhase = 'given' | 'when' | 'then';

export interface RowTouch {
  readonly kind: 'row';
  readonly database: string;
  readonly table: string;
  readonly change: 'created' | 'updated' | 'removed';
  /** The primary key's columns and values; absent for a table without one. */
  readonly key?: PlainRow;
  readonly before?: PlainRow;
  readonly after?: PlainRow;
  /** The declared system the table belongs to. */
  readonly systemKey?: string;
  /** The table's key in that system, `orders` in `db:orders`. */
  readonly part?: string;
}

/** A table too large to keep in memory: its change by count only. */
export interface CountedRowsTouch {
  readonly kind: 'rows';
  readonly database: string;
  readonly table: string;
  readonly countChange: number;
  readonly systemKey?: string;
  readonly part?: string;
}

/** The rows a step changed past the limit of those listed. */
export interface UnlistedRowsTouch {
  readonly kind: 'unlisted';
  readonly database: string;
  readonly table: string;
  readonly count: number;
  readonly systemKey?: string;
  readonly part?: string;
}

/** How a mock names the calls it answers, as WireMock writes it. */
export interface MockPath {
  readonly kind: 'url' | 'urlPath' | 'urlPattern' | 'urlPathPattern' | 'urlPathTemplate';
  readonly value: string;
}

export interface MockResponse {
  readonly status: number;
  readonly headers?: Readonly<Record<string, unknown>>;
  readonly body?: unknown;
  /** A body the server reads from its files, named. */
  readonly bodyFile?: string;
}

/** A mock a step posted, replaced or removed on the mock server. */
export interface MockTouch {
  readonly kind: 'mock';
  readonly change: 'posted' | 'replaced' | 'removed';
  readonly id: string;
  readonly name?: string;
  readonly method: string;
  readonly path?: MockPath;
  /** What it matches beyond its method and path: headers, query, body patterns. */
  readonly request?: Readonly<Record<string, unknown>>;
  readonly response: MockResponse;
  /** The declared external API, and its operation, whose route the mock answers. */
  readonly systemKey?: string;
  readonly part?: string;
}

/** Calls the mock server received during a step, alike ones counted together. */
export interface CallTouch {
  readonly kind: 'call';
  /** The `Host` header: which service was called when several share one mock server. */
  readonly host?: string;
  readonly method: string;
  readonly path: string;
  readonly query?: string;
  readonly body?: unknown;
  readonly response?: { readonly status: number; readonly body?: unknown; readonly file?: ServedFileFacts };
  readonly count: number;
  readonly servedBy?: { readonly id: string; readonly name?: string };
  readonly matched?: boolean;
  /** A read is an input of the act, not an effect: a query declared, else a method that only reads. Absent in an older run. */
  readonly reads?: boolean;
  readonly systemKey?: string;
  readonly part?: string;
}

/** A message a step sent on the broker. */
export interface MessageTouch {
  readonly kind: 'message';
  /** The real topic, prefix included. */
  readonly topic: string;
  readonly partition: number;
  readonly key?: string;
  readonly headers?: Readonly<Record<string, string>>;
  /** JSON as read, text, `{ schemaId, base64 }` for Confluent Avro, base64 for other bytes, null for a deletion. */
  readonly value: unknown;
  readonly encoding: 'json' | 'text' | 'avro' | 'bytes' | 'deletion';
  /** The declared topic it travels on, `bus:orders`. */
  readonly systemKey?: string;
}

export type Touch = RowTouch | CountedRowsTouch | UnlistedRowsTouch | MockTouch | CallTouch | MessageTouch;

export interface ObservedStep {
  /** 1-based, in the feature file; a Background step's own line. */
  readonly line: number;
  readonly text: string;
  readonly phase: StepPhase;
  readonly fromBackground: boolean;
  readonly touched: readonly Touch[];
}

export type PlayedStep = Omit<ObservedStep, 'touched'>;

/** What `run --observe` writes for a scenario: each step, with what it touched. */
export interface ObservedScenario {
  readonly steps: readonly ObservedStep[];
  /** What could not be watched, and why: a bus whose service publishes straight into a queue. */
  readonly unwatched?: readonly string[];
}

/**
 * A gesture or request and whether it presented credentials. Keyed by trace like a request: the acting actor
 * does not know its scenario.
 */
export interface ActRecord {
  readonly actor: string;
  readonly authenticated: boolean;
  /** The `ActorHasInvalidCredentials` reason, when the credentials presented were damaged on purpose. */
  readonly invalid?: string;
  /** Signed in by a sign-in under test, on a screen image: an identity nobody declared, counted in no access context. */
  readonly throughSignIn?: true;
}

/** An act of the scenario, in the order the acts ran. */
export interface AnsweredAct {
  readonly useCase: string;
  /** Absent when the act threw, or returned no HTTP response. */
  readonly status?: number;
  /** Absent outside a Cucumber run. */
  readonly phase?: StepPhase;
  /** Absent when the act returned a response it built itself: none of its requests is known to be the one. */
  readonly request?: number;
}

/** A route the act called that no external API operation declares. */
export interface UndeclaredCall {
  readonly method: string;
  readonly path: string;
  readonly count: number;
  /**
   * The backends that declare its route under a mount point the call did not reach: sent without the prefix.
   * Each one, when several do: the call does not say which it was meant for.
   */
  readonly expectedAt?: readonly { readonly backend: string; readonly address: string }[];
}

export type UnverifiedKind = 'authentication' | 'afterOpening' | 'duringLoading';

/** In the order a reader looks for them: what seems to sign in, what the act left, what the page loaded. */
export const UNVERIFIED_KINDS: readonly UnverifiedKind[] = ['authentication', 'afterOpening', 'duringLoading'];

/** The undeclared calls of a front act, sorted by what the library saw around them: none of them is claimed. */
export type UnverifiedCalls = Readonly<Record<UnverifiedKind, readonly UndeclaredCall[]>>;

export function unverifiedCallsOf(unverified: UnverifiedCalls | undefined): readonly UndeclaredCall[] {
  return unverified === undefined ? [] : UNVERIFIED_KINDS.flatMap((kind) => unverified[kind]);
}

/** A route seen at two moments is one route left to verify. */
export function unverifiedRoutesCountOf(unverified: Readonly<Record<UnverifiedKind, readonly { readonly method: string; readonly path: string }[]>>): number {
  return new Set(UNVERIFIED_KINDS.flatMap((kind) => unverified[kind]).map(({ method, path }) => `${method} ${path}`)).size;
}

/** The calls an operation received during the act, whatever mock answered them: a scenario's stub or the base one. */
export interface OperationCalls {
  /** `system:operation`, as the operation's effects are named. */
  readonly operation: string;
  readonly count: number;
}

/** A call of the act a static mapping answered: the scenario relied on it without preparing it. */
export interface StaticCall {
  /** `system:operation`, when an operation declares its route. */
  readonly operation?: string;
  readonly method: string;
  readonly path: string;
  readonly count: number;
  /** What each call sent and the answer it got, as the payload view reads them. */
  readonly samples: readonly string[];
}

/** What the access refusals of a scenario left of it. */
export interface RefusalFacts {
  /**
   * The refusal a `Then.UI.AccessDenied` confirmed, its kind told by the identity the actor presented; `atOpening` when
   * the last gesture tried before it was the opening of a page, which is then the page refused.
   */
  readonly refusal?: { readonly kind: 'unauthenticated' | 'forbidden'; readonly atOpening?: true };
  /** The `When` phrases a refusal ended before they were played through: none of their ways of doing is proven by it. */
  readonly cutWaySteps?: readonly string[];
}

/** A step whose emptiness on screen held from the first read. */
export interface EarlyEmptiness {
  readonly line: number;
  readonly text: string;
}

export interface UnmockedQuery {
  /** `system:operation`. */
  readonly operation: string;
  readonly method: string;
  readonly path: string;
  readonly count: number;
  /** What each call sent and what the mock server answered by itself. */
  readonly samples: readonly string[];
}

/** A message a step sent to the service under test: what it receives, measured as what it emits is. */
export interface SentMessage {
  /** The push subject (`mute`), or the `type` a bus payload carries: the id its emitter's run gives it. */
  readonly id: string;
  readonly kind: SentToService['kind'];
  readonly step: StepPhase;
  /** What it carried, as JSON or the text it was: what an arrow's proof compares. */
  readonly payload?: string;
}

/** A table no view declares that the act wrote. */
export interface UndeclaredTable {
  /** The database instance of the infra. */
  readonly database: string;
  readonly table: string;
  readonly countChange?: number;
}

/** An empty `met` says the act never met the failure the scenario put; `unknown`, that a re-read failed. */
export interface OutageMet {
  readonly system: string;
  readonly met: readonly string[];
  readonly missed?: readonly string[];
  readonly unknown?: true;
}

/** One resource an act targets, with the scopes declared for it — none when nothing places it. */
export interface TargetedResource {
  readonly resource: string;
  readonly scopes: readonly string[];
}

/**
 * An act that targets resources: who acted, the scopes that actor has, and each resource's scopes.
 * Recorded as declared, never judged here: the report compares them.
 */
export interface ScopedAct {
  readonly actor: string;
  readonly actorScopes: readonly string[];
  readonly targets: readonly TargetedResource[];
  /** The HTTP status the act received; absent for a gesture or an act that threw. */
  readonly status?: number;
  /** Whether the response held nothing, never the body: a body may carry someone else's data into the model. */
  readonly emptyResponse?: boolean;
}

/**
 * What a run could not see of a scenario's systems: its push channel refused the connection, a bus still carried
 * messages once the wait was over or could not tell whether it did, a view was built too late to be reset or subscribed. Its effects may be missing.
 */
export interface Unobserved {
  readonly reason: 'channelRefused' | 'busLate' | 'busUnverified' | 'viewBuiltLate';
  /** The view, or the name of the bus in the infra. */
  readonly system: string;
  /** What the application answered to a refused connection. */
  readonly cause?: string;
  /** How long a late bus was waited for. */
  readonly waitedMs?: number;
}
