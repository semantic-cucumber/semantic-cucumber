import type { DeepPartial } from '../deep-merge';
import { JournalObservable } from '../../core/journal';
import { noteAwaitedWrite, noteOutageStub, noteStubbedCommand, noteStubbedQuery } from '../stubbed-queries';
import { unreadableBodyReason, type ExternalApiDriver, type RecordedRequest } from '../external-api.driver';
import { changedDuringAct } from '../../core/window';
import type { ReceivedCall } from '../received-call';
import type { ObservableForm } from '../../core/system';
import type { StubsResolver, ParamsOf, QueryNamesOf, ResponseOf, OperationMatch, OperationDefinition, CommandDeclaration, QueryDeclaration, OutboundFamily } from './operation-types';
import { isOutage, bodyStub, BodyMatcher, outageChoice, statusGiven, type StubChoice, type StubTarget } from './stubs';
import { checkedParams, CommandParamsStubber, formerParamsForm, ParamsStubber } from './params-stubber';
import type { ServedFileOptions } from '../served-file';
import { AfterWriteStubber } from './after-write';
import { withoutSecrets } from '../../core/sensitive-values';
import { recordedAll, parametersOfRequest, callOfRequest, onRouteOf, type ApiRoute, bodyMatchesDefinition } from './recorded-calls';

export function routeOf(value: unknown): ApiRoute | undefined {
  return value instanceof Operation || value instanceof Query ? value.route : undefined;
}

/**
 * Its call is no effect of the scenario, never a leaf of the composite: `none()` on the system ignores it. Yet
 * it is observable, mirroring an Operation: it measures what is read (the response), to capture a use case's input.
 */
export class Query<Params extends string = string, QueryNames extends string = never, Response = unknown> extends JournalObservable<RecordedRequest> {
  readonly name: string;

  /** The parent system's `backend:name`, without the operation: joins an observation to its declaration by identity. */
  readonly systemKey: string;

  readonly kind = 'ResponseReceived';

  /** A read is still a call the external API received: whether to check it is the scenario's business. */
  readonly semanticFamily = 'call' as const;

  private constructor(
    name: string,
    systemKey: string,
    private readonly definition: OperationDefinition,
    private readonly resolveStubs: StubsResolver,
  ) {
    super();
    this.name = name;
    this.systemKey = systemKey;
  }

  /** Resolved on use: a query declared as an instance field never reads the registry at import. */
  private get stubs(): ExternalApiDriver {
    return this.resolveStubs();
  }

  /** @internal — through `createOperations`. */
  static bind<P extends string, Q extends string, R>(
    name: string,
    systemKey: string,
    declared: QueryDeclaration<P, Q, R>,
    resolveStubs: StubsResolver,
  ): Query<P, Q, R> {
    return new Query<P, Q, R>(name, systemKey, declared.definition, resolveStubs);
  }

  get description(): string {
    return this.definition.description;
  }

  get route(): ApiRoute {
    return { method: this.definition.match.method, path: this.definition.match.path };
  }

  /** Its calls are told from another operation's on the same route by the body its `match` names. */
  get distinguishedByBody(): boolean {
    return this.definition.match.body !== undefined;
  }

  /** Whether a call on its route carries the body its `match` names: what tells it from another operation's there. */
  carriesItsBody(request: RecordedRequest): boolean {
    return bodyMatchesDefinition(this.definition, request);
  }

  /**
   * The body may be a function of `prev`, the body already placed for this resource (`undefined` the first time):
   * `succeeds(prev => ({ ...prev, … }))` accumulates across `Given`s; `prev` is forgotten each scenario.
   */
  // The builder's overload first: without a declared base, `Response` is `unknown`, which would swallow the function
  // and leave `prev` implicitly `any`.
  succeeds(build: (prev: Response) => Response): Promise<void>;
  succeeds(body?: Response): Promise<void>;
  succeeds(...given: unknown[]): Promise<void> {
    if (given.length > 1) throw formerParamsForm(this.name, 'succeeds');
    return this.everyRequest().succeeds(given[0] as Response);
  }

  /** A file in place of a body: its path from the root of the project, its type told by its extension. */
  succeedsWithFile(path: string, options?: ServedFileOptions): Promise<void>;
  succeedsWithFile(...given: unknown[]): Promise<void> {
    if (typeof given[0] !== 'string') throw formerParamsForm(this.name, 'succeedsWithFile');
    return this.everyRequest().succeedsWithFile(given[0], given[1] as ServedFileOptions | undefined);
  }

  /** Builds on the response already placed for the resource, or else the base: `merges({ roles: ['pro'] })`. */
  merges(partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 1) throw formerParamsForm(this.name, 'merges');
    return this.everyRequest().merges(given[0] as DeepPartial<Response>);
  }

  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    return this.everyRequest().failsWith(statusGiven(this.name, given[0]), given[1]);
  }

  unknownResource(): Promise<void>;
  unknownResource(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unknownResource');
    return this.everyRequest().unknownResource();
  }

  unavailable(): Promise<void>;
  unavailable(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unavailable');
    return this.everyRequest().unavailable();
  }

  /** `whenParams({ orderId }).succeeds(…)`: only the requests that carry these params, path or query, get this answer. */
  whenParams(params: Partial<Record<Params, string>>): ParamsStubber<Params, Response> {
    return new ParamsStubber<Params, Response>(this.stubTarget, checkedParams(this.name, params), (status, choice) => this.noteStub(status, choice));
  }

  /** `whenBody.equals({ … }).succeeds(…)`. */
  get whenBody(): BodyMatcher<Response> {
    return new BodyMatcher<Response>((body, response) => bodyStub(this.name, this.definition, this.stubs, body, response), this.definition, (status, choice) => this.noteStub(status, choice), this.name);
  }

  private everyRequest(): ParamsStubber<Params, Response> {
    return new ParamsStubber<Params, Response>(this.stubTarget, {}, (status, choice) => this.noteStub(status, choice));
  }

  private get stubTarget(): StubTarget {
    return { name: this.name, definition: this.definition, stubs: () => this.stubs };
  }

  private noteStub(status: number, choice?: StubChoice): Promise<void> {
    if (isOutage(status)) return noteOutageStub({ operation: this, system: this.systemKey, kind: 'query', whole: false, ...outageChoice(this.name, this.definition, choice) });
    return noteStubbedQuery(this);
  }

  get expectedBody(): OperationMatch['body'] {
    return this.definition.match.body;
  }

  /**
   * `after(api.removePhotos).succeeds((album, removal) => …)`: the answer once the API accepted that write;
   * `after(api.removePhotos.whenParams({ id }))`, once it accepted it for those params.
   */
  after<W extends string, WQ extends string, WR>(write: Operation<W, WQ, WR> | CommandParamsStubber<W, WR, WQ>): AfterWriteStubber<Params, Response>;
  after(...given: unknown[]): AfterWriteStubber<Params, Response> {
    if (given.length > 1) throw new Error(`${this.name}.after(write, where) is gone: write .after(write.whenParams(where)).`);
    const [write, where] = given[0] instanceof CommandParamsStubber ? [given[0].command, given[0].params] : [given[0], undefined];
    if (!(write instanceof Operation)) throw readAsTrigger((write as { name?: string }).name);
    noteAwaitedWrite(this.name, write);
    return new AfterWriteStubber<Params, Response>(
      { name: this.name, definition: this.definition, stubs: () => this.stubs, note: (status) => this.noteStub(status) },
      {
        name: write.name,
        match: { ...write.route, ...(write.expectedBody === undefined ? {} : { body: write.expectedBody }) },
        ...(where === undefined ? {} : { where }),
      },
    );
  }

  all(): Promise<readonly RecordedRequest[]> {
    return recordedAll(this.name, this.definition, this.stubs);
  }

  /**
   * Read by route, not by mock name: a query mocked dynamically (`succeeds`, `whenBody`) is placed under a derived name
   * `recorded(name)` cannot find. The route identifies the query whatever mock served it.
   */
  protected entries(): Promise<readonly RecordedRequest[]> {
    return onRouteOf(this.definition, this.stubs);
  }

  parametersOf(request: RecordedRequest): Record<string, string> {
    return parametersOfRequest(this.definition, request);
  }

  /** A query is checked as a command is: its route and query parameters apart, and its decoded body. */
  callOf(request: RecordedRequest): ReceivedCall<Exclude<Params, QueryNames>, QueryNames> {
    return callOfRequest(this.definition, request) as ReceivedCall<Exclude<Params, QueryNames>, QueryNames>;
  }
}

/**
 * Carries the identity of the interaction, never the external API's answer: the scenario decides whether it accepts,
 * refuses or fails. Named in the active present (`reserveStock`, not `stockReserved`): it is what the application asks;
 * the past tense belongs to the Gherkin sentence that checks it.
 */
export class Operation<Params extends string = string, QueryNames extends string = never, Response = unknown> extends JournalObservable<RecordedRequest> {
  readonly form: ObservableForm = 'journal';

  /** For the cross-cutting views: this leaves the system. */
  readonly kind = 'RequestSent';

  /** A call, unless the system declaring it says otherwise: a mailbox sends messages. */
  readonly semanticFamily: OutboundFamily = 'call';

  private constructor(
    readonly name: string,
    /** See `Query.systemKey`. */
    readonly systemKey: string,
    private readonly definition: OperationDefinition,
    private readonly resolveStubs: StubsResolver,
  ) {
    super();
  }

  /** Resolved on use: a command declared as an instance field never reads the registry at import. */
  private get stubs(): ExternalApiDriver {
    return this.resolveStubs();
  }

  static command<const D extends OperationDefinition>(definition: D): CommandDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>> {
    return { kind: 'command', definition } as CommandDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>>;
  }

  static query<const D extends OperationDefinition>(definition: D): QueryDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>> {
    return { kind: 'query', definition } as QueryDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>>;
  }

  /** @internal — through `createOperations`. */
  static bind<P extends string, Q extends string, R>(
    name: string,
    systemKey: string,
    declared: CommandDeclaration<P, Q, R>,
    resolveStubs: StubsResolver,
  ): Operation<P, Q, R> {
    return new Operation<P, Q, R>(name, systemKey, declared.definition, resolveStubs);
  }

  get description(): string {
    return this.definition.description;
  }

  get route(): ApiRoute {
    return { method: this.definition.match.method, path: this.definition.match.path };
  }

  /** Its calls are told from another operation's on the same route by the body its `match` names. */
  get distinguishedByBody(): boolean {
    return this.definition.match.body !== undefined;
  }

  /** Whether a call on its route carries the body its `match` names: what tells it from another operation's there. */
  carriesItsBody(request: RecordedRequest): boolean {
    return bodyMatchesDefinition(this.definition, request);
  }

  /**
   * Placed with a high priority, covering the baseline mock for the scenario. `whenParams(…).succeeds(body)` answers
   * for that resource only: without it, nothing would return Alice for `order-a` and Bob for `order-b`; two calls on
   * the same values update the first. The body may be a function of `prev`, as on `Query.succeeds`.
   */
  // The builder's overload first: without a declared base, `Response` is `unknown`, which would swallow the function
  // and leave `prev` implicitly `any`.
  succeeds(build: (prev: Response) => Response): Promise<void>;
  succeeds(body?: Response): Promise<void>;
  succeeds(...given: unknown[]): Promise<void> {
    if (given.length > 1) throw formerParamsForm(this.name, 'succeeds');
    return this.everyRequest().succeeds(given[0] as Response);
  }

  /** A file in place of a body: its path from the root of the project, its type told by its extension. */
  succeedsWithFile(path: string, options?: ServedFileOptions): Promise<void>;
  succeedsWithFile(...given: unknown[]): Promise<void> {
    if (typeof given[0] !== 'string') throw formerParamsForm(this.name, 'succeedsWithFile');
    return this.everyRequest().succeedsWithFile(given[0], given[1] as ServedFileOptions | undefined);
  }

  /** Builds on the response already placed for the resource, or else the base: `merges({ roles: ['pro'] })`. */
  merges(partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 1) throw formerParamsForm(this.name, 'merges');
    return this.everyRequest().merges(given[0] as DeepPartial<Response>);
  }

  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    return this.everyRequest().failsWith(statusGiven(this.name, given[0]), given[1]);
  }

  unknownResource(): Promise<void>;
  unknownResource(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unknownResource');
    return this.everyRequest().unknownResource();
  }

  unavailable(): Promise<void>;
  unavailable(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unavailable');
    return this.everyRequest().unavailable();
  }

  /** `whenParams({ orderId }).succeeds(…)`: only the requests that carry these params, path or query, get this answer. */
  whenParams(params: Partial<Record<Params, string>>): CommandParamsStubber<Params, Response, QueryNames> {
    return new CommandParamsStubber<Params, Response, QueryNames>(this.stubTarget, checkedParams(this.name, params), (status, choice) => this.noteStub(status, choice), this);
  }

  /** `whenBody.equals({ … }).succeeds(…)`. */
  get whenBody(): BodyMatcher<Response> {
    return new BodyMatcher<Response>((body, response) => bodyStub(this.name, this.definition, this.stubs, body, response), this.definition, (status, choice) => this.noteStub(status, choice), this.name);
  }

  private everyRequest(): ParamsStubber<Params, Response> {
    return new ParamsStubber<Params, Response>(this.stubTarget, {}, (status, choice) => this.noteStub(status, choice));
  }

  private get stubTarget(): StubTarget {
    return { name: this.name, definition: this.definition, stubs: () => this.stubs };
  }

  private noteStub(status: number, choice?: StubChoice): Promise<void> {
    if (isOutage(status)) return noteOutageStub({ operation: this, system: this.systemKey, kind: 'command', whole: false, ...outageChoice(this.name, this.definition, choice) });
    return noteStubbedCommand(this);
  }

  get expectedBody(): OperationMatch['body'] {
    return this.definition.match.body;
  }

  /** `async` on purpose: `changedDuringAct` throws synchronously, and a caller relying on `.catch()` would miss it. */
  async requests(): Promise<RecordedRequest[]> {
    return changedDuringAct<RecordedRequest[]>(this);
  }

  /** Outside any window. */
  all(): Promise<readonly RecordedRequest[]> {
    return recordedAll(this.name, this.definition, this.stubs);
  }

  /**
   * The calls that reached the route without the body its `match` names, said when a check found none of its own:
   * "no call" while the application did call the route, with another template, would cost an hour of debugging.
   */
  async nearMissesNote(): Promise<string | undefined> {
    if (this.definition.match.body === undefined) return undefined;
    const onRoute = await onRouteOf(this.definition, this.stubs);
    const nearMisses = onRoute.filter((request) => !bodyMatchesDefinition(this.definition, request));
    if (nearMisses.length === 0) return undefined;
    const unreadable = nearMisses.flatMap((request) => unreadableBodyReason(request) ?? []);
    return [
      `${nearMisses.length} call(s) reached the route without matching the expected body:`,
      ...nearMisses.map((request) => `  ${request.method} ${request.url}`),
      `  expected: ${JSON.stringify(withoutSecrets(this.definition.match.body.contains))}`,
      `  received: ${nearMisses.map((request) => withoutSecrets(request.bodyText)).join(' · ') || '(empty)'}`,
      ...unreadable.map((reason) => `  unreadable: ${reason}`),
    ].join('\n');
  }

  protected async entries(): Promise<readonly RecordedRequest[]> {
    return (await onRouteOf(this.definition, this.stubs)).filter((request) =>
      bodyMatchesDefinition(this.definition, request),
    );
  }

  /** The path wins over the query: two identical names are a declaration error, not a chance to guess. */
  parametersOf(request: RecordedRequest): Record<string, string> {
    return parametersOfRequest(this.definition, request);
  }

  /** What a check of this operation compares: its route and query parameters apart, and its decoded body. */
  callOf(request: RecordedRequest): ReceivedCall<Exclude<Params, QueryNames>, QueryNames> {
    return callOfRequest(this.definition, request) as ReceivedCall<Exclude<Params, QueryNames>, QueryNames>;
  }
}

function readAsTrigger(name: string | undefined): Error {
  return new Error(`${name ?? 'This operation'} is a read: only a write the API accepts brings another answer in. Name a command in after().`);
}

/** An external API's operation: its mock server comes with the infra's `withApi`. */
export function isApiOperation(value: unknown): boolean {
  return value instanceof Operation || value instanceof Query;
}
