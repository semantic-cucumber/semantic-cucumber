import type { DeepPartial } from '../deep-merge';
import { JournalObservable } from '../../core/journal';
import { noteAwaitedWrite, noteOutageStub, noteStubbedCommand, noteStubbedQuery } from '../stubbed-queries';
import type { ExternalApiDriver, RecordedRequest } from '../external-api.driver';
import { changedDuringAct } from '../../core/window';
import type { CALL_COMPARED, ComparedAsCall, ReceivedCall } from '../received-call';
import type { ObservableForm } from '../../core/system';
import type { StubsResolver, ParamsOf, QueryNamesOf, ResponseOf, OperationMatch, OperationDefinition, CommandDeclaration, QueryDeclaration, OutboundFamily, AnswerBody } from './operation-types';
import { isOutage, bodyStub, BodyMatcher, outageChoice, statusGiven, successStatusGiven, type StubChoice, type StubTarget } from './stubs';
import { checkedParams, CommandParamsStubber, FOLLOWED_WRITE, formerParamsForm, ParamsStubber } from './params-stubber';
import type { ServedFileOptions } from '../served-file';
import { AfterWriteStubber, WRITE_STUBS } from './after-write';
import { parametersOfRequest, callOfRequest, type ApiRoute, recognisedCallsOf, nearMissesNoteOf, bodyMatchesDefinition } from './recorded-calls';

export function routeOf(value: unknown): ApiRoute | undefined {
  return value instanceof Command || value instanceof Query ? value.route : undefined;
}

export function bodyMatcherOf(operation: Command | Query): ((request: RecordedRequest) => boolean) | undefined {
  return operation.distinguishedByBody ? (request) => operation.carriesItsBody(request) : undefined;
}

/**
 * Its call is no effect of the scenario, never a leaf of the composite: `none()` on the system ignores it. Yet
 * it is observable, mirroring a Command: it measures what is read (the response), to capture a use case's input.
 */
export class Query<Params extends string = string, QueryNames extends string = never, Response = unknown>
  extends JournalObservable<RecordedRequest>
  implements ComparedAsCall<ReceivedCall<Exclude<Params, QueryNames>, QueryNames>>
{
  declare readonly [CALL_COMPARED]: ReceivedCall<Exclude<Params, QueryNames>, QueryNames>;

  readonly name: string;

  /** @internal The parent system's `backend:name`, without the operation: joins an observation to its declaration by identity. */
  readonly systemKey: string;

  /** @internal */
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

  /** @internal */
  get description(): string {
    return this.definition.description;
  }

  /** @internal */
  get route(): ApiRoute {
    return { method: this.definition.match.method, path: this.definition.match.path };
  }

  /** @internal Its calls are told from another operation's on the same route by the body its `match` names. */
  get distinguishedByBody(): boolean {
    return this.definition.match.body !== undefined;
  }

  /** @internal Whether a call on its route carries the body its `match` names: what tells it from another operation's there. */
  carriesItsBody(request: RecordedRequest): boolean {
    return bodyMatchesDefinition(this.definition, request);
  }

  /**
   * The body may be a function of `prev`, the body already placed for this resource (`undefined` the first time):
   * `succeedsWith(200, prev => ({ ...prev, … }))` accumulates across `Given`s; `prev` is forgotten each scenario.
   */
  // The builder's overload first: without a declared base, `Response` is `unknown`, which would swallow the function
  // and leave `prev` implicitly `any`.
  succeedsWith(status: number, build: (prev: Response) => Response): Promise<void>;
  succeedsWith<Status extends number>(status: Status, body?: AnswerBody<Status, Response>): Promise<void>;
  succeedsWith(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw formerParamsForm(this.name, 'succeedsWith');
    return this.everyRequest().succeedsWith(successStatusGiven(this.name, 'succeedsWith', given[0]), given[1] as never);
  }

  /** A file in place of a body: its path from the root of the project, its type told by its extension. */
  succeedsWithFile(status: number, path: string, options?: ServedFileOptions): Promise<void>;
  succeedsWithFile(...given: unknown[]): Promise<void> {
    const status = successStatusGiven(this.name, 'succeedsWithFile', given[0]);
    if (typeof given[1] !== 'string') throw formerParamsForm(this.name, 'succeedsWithFile');
    return this.everyRequest().succeedsWithFile(status, given[1], given[2] as ServedFileOptions | undefined);
  }

  /** Builds on the response already placed for the resource, or else the base: `merges(200, { roles: ['pro'] })`. */
  merges(status: number, partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw formerParamsForm(this.name, 'merges');
    return this.everyRequest().merges(successStatusGiven(this.name, 'merges', given[0]), given[1] as DeepPartial<Response>);
  }

  /** Answers this error status, with an optional body. */
  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    return this.everyRequest().failsWith(statusGiven(this.name, given[0]), given[1]);
  }

  /** Answers 404, the resource does not exist. */
  unknownResource(): Promise<void>;
  unknownResource(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unknownResource');
    return this.everyRequest().unknownResource();
  }

  /** Answers 503, the service is unavailable. */
  unavailable(): Promise<void>;
  unavailable(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unavailable');
    return this.everyRequest().unavailable();
  }

  /** `whenParams({ orderId }).succeedsWith(…)`: only the requests that carry these params, path or query, get this answer. */
  whenParams(params: Partial<Record<Params, string>>): ParamsStubber<Params, Response> {
    return new ParamsStubber<Params, Response>(this.stubTarget, checkedParams(this.name, params), (status, choice) => this.noteStub(status, choice));
  }

  /** `whenBody.equals({ … }).succeedsWith(…)`. */
  get whenBody(): BodyMatcher<Response> {
    return BodyMatcher.of<Response>((body, response) => bodyStub(this.name, this.definition, this.stubs, body, response), this.definition, (status, choice) => this.noteStub(status, choice), this.name);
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

  /** @internal */
  get expectedBody(): OperationMatch['body'] {
    return this.definition.match.body;
  }

  /**
   * `after(api.removePhotos).succeedsWith(200, (album, removal) => …)`: the answer once the API accepted that write;
   * `after(api.removePhotos.whenParams({ id }))`, once it accepted it for those params.
   */
  after<W extends string, WQ extends string, WR>(write: Command<W, WQ, WR> | CommandParamsStubber<W, WR, WQ>): AfterWriteStubber<Params, Response>;
  after(...given: unknown[]): AfterWriteStubber<Params, Response> {
    if (given.length > 1) throw new Error(`${this.name}.after(write, where) is gone: write .after(write.whenParams(where)).`);
    const [write, where] = given[0] instanceof CommandParamsStubber ? [given[0][FOLLOWED_WRITE], given[0].params] : [given[0], undefined];
    if (!(write instanceof Command)) throw readAsTrigger((write as { name?: string }).name);
    noteAwaitedWrite(this.name, write);
    return AfterWriteStubber.of<Params, Response>(
      { name: this.name, definition: this.definition, stubs: () => this.stubs, note: (status) => this.noteStub(status) },
      {
        name: write.name,
        stubs: () => write[WRITE_STUBS],
        match: { ...write.route, ...(write.expectedBody === undefined ? {} : { body: write.expectedBody }) },
        ...(where === undefined ? {} : { where }),
      },
    );
  }

  all(): Promise<readonly RecordedRequest[]> {
    return recognisedCallsOf(this.definition, this.stubs);
  }

  /**
   * Read by route, not by mock name: a query mocked dynamically (`succeedsWith`, `whenBody`) is placed under a derived name
   * `recorded(name)` cannot find. The route and the body its `match` names identify the query whatever mock served it.
   */
  protected entries(): Promise<readonly RecordedRequest[]> {
    return recognisedCallsOf(this.definition, this.stubs);
  }

  /** @internal */
  nearMissesNote(): Promise<string | undefined> {
    return nearMissesNoteOf(this.definition, this.stubs);
  }

  /** @internal */
  parametersOf(request: RecordedRequest): Record<string, string> {
    return parametersOfRequest(this.definition, request);
  }

  /** @internal A query is checked as a command is: its route and query parameters apart, and its decoded body. */
  callOf(request: RecordedRequest): ReceivedCall<Exclude<Params, QueryNames>, QueryNames> {
    return callOfRequest(this.definition, request) as ReceivedCall<Exclude<Params, QueryNames>, QueryNames>;
  }
}

/** How a system declares its operations: a command writes, a query reads. */
export const Operation = {
  /**
   * A call that writes at the external API. Its calls count when the whole system is checked, as in `.not.requested(payments, …)`.
   *
   * ```ts
   * refund: Operation.command({ description: 'Refund', match: { method: 'POST', path: '/refunds/:orderId' } }),
   * ```
   */
  command<const D extends OperationDefinition>(definition: D): CommandDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>> {
    return { kind: 'command', definition } as CommandDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>>;
  },

  /**
   * A call that only reads. You can check it on its own, but it is no effect when the whole system is checked.
   *
   * ```ts
   * stock: Operation.query({ description: 'Stock', match: { method: 'GET', path: '/stock/:sku' } }),
   * ```
   */
  query<const D extends OperationDefinition>(definition: D): QueryDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>> {
    return { kind: 'query', definition } as QueryDeclaration<ParamsOf<D>, QueryNamesOf<D>, ResponseOf<D>>;
  },
};

/**
 * Carries the identity of the interaction, never the external API's answer: the scenario decides whether it accepts,
 * refuses or fails. Named in the active present (`reserveStock`, not `stockReserved`): it is what the application asks;
 * the past tense belongs to the Gherkin sentence that checks it.
 */
export class Command<Params extends string = string, QueryNames extends string = never, Response = unknown>
  extends JournalObservable<RecordedRequest>
  implements ComparedAsCall<ReceivedCall<Exclude<Params, QueryNames>, QueryNames>>
{
  declare readonly [CALL_COMPARED]: ReceivedCall<Exclude<Params, QueryNames>, QueryNames>;

  readonly form: ObservableForm = 'journal';

  /** @internal For the cross-cutting views: this leaves the system. */
  readonly kind = 'RequestSent';

  /** A call, unless the system declaring it says otherwise: a mailbox sends messages. */
  readonly semanticFamily: OutboundFamily = 'call';

  private constructor(
    readonly name: string,
    /** @internal See `Query.systemKey`. */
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

  /** @internal */
  get [WRITE_STUBS](): ExternalApiDriver {
    return this.stubs;
  }

  /** @internal — through `createOperations`. */
  static bind<P extends string, Q extends string, R>(
    name: string,
    systemKey: string,
    declared: CommandDeclaration<P, Q, R>,
    resolveStubs: StubsResolver,
  ): Command<P, Q, R> {
    return new Command<P, Q, R>(name, systemKey, declared.definition, resolveStubs);
  }

  /** @internal */
  get description(): string {
    return this.definition.description;
  }

  /** @internal */
  get route(): ApiRoute {
    return { method: this.definition.match.method, path: this.definition.match.path };
  }

  /** @internal Its calls are told from another operation's on the same route by the body its `match` names. */
  get distinguishedByBody(): boolean {
    return this.definition.match.body !== undefined;
  }

  /** @internal Whether a call on its route carries the body its `match` names: what tells it from another operation's there. */
  carriesItsBody(request: RecordedRequest): boolean {
    return bodyMatchesDefinition(this.definition, request);
  }

  /**
   * Placed with a high priority, covering the baseline mock for the scenario. `whenParams(…).succeedsWith(status, body)` answers
   * for that resource only: without it, nothing would return Alice for `order-a` and Bob for `order-b`; two calls on
   * the same values update the first. The body may be a function of `prev`, as on `Query.succeedsWith`.
   */
  // The builder's overload first: without a declared base, `Response` is `unknown`, which would swallow the function
  // and leave `prev` implicitly `any`.
  succeedsWith(status: number, build: (prev: Response) => Response): Promise<void>;
  succeedsWith<Status extends number>(status: Status, body?: AnswerBody<Status, Response>): Promise<void>;
  succeedsWith(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw formerParamsForm(this.name, 'succeedsWith');
    return this.everyRequest().succeedsWith(successStatusGiven(this.name, 'succeedsWith', given[0]), given[1] as never);
  }

  /** A file in place of a body: its path from the root of the project, its type told by its extension. */
  succeedsWithFile(status: number, path: string, options?: ServedFileOptions): Promise<void>;
  succeedsWithFile(...given: unknown[]): Promise<void> {
    const status = successStatusGiven(this.name, 'succeedsWithFile', given[0]);
    if (typeof given[1] !== 'string') throw formerParamsForm(this.name, 'succeedsWithFile');
    return this.everyRequest().succeedsWithFile(status, given[1], given[2] as ServedFileOptions | undefined);
  }

  /** Builds on the response already placed for the resource, or else the base: `merges(200, { roles: ['pro'] })`. */
  merges(status: number, partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw formerParamsForm(this.name, 'merges');
    return this.everyRequest().merges(successStatusGiven(this.name, 'merges', given[0]), given[1] as DeepPartial<Response>);
  }

  /** Answers this error status, with an optional body. */
  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    return this.everyRequest().failsWith(statusGiven(this.name, given[0]), given[1]);
  }

  /** Answers 404, the resource does not exist. */
  unknownResource(): Promise<void>;
  unknownResource(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unknownResource');
    return this.everyRequest().unknownResource();
  }

  /** Answers 503, the service is unavailable. */
  unavailable(): Promise<void>;
  unavailable(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.name, 'unavailable');
    return this.everyRequest().unavailable();
  }

  /** `whenParams({ orderId }).succeedsWith(…)`: only the requests that carry these params, path or query, get this answer. */
  whenParams(params: Partial<Record<Params, string>>): CommandParamsStubber<Params, Response, QueryNames> {
    return new CommandParamsStubber<Params, Response, QueryNames>(this.stubTarget, checkedParams(this.name, params), (status, choice) => this.noteStub(status, choice), this);
  }

  /** `whenBody.equals({ … }).succeedsWith(…)`. */
  get whenBody(): BodyMatcher<Response> {
    return BodyMatcher.of<Response>((body, response) => bodyStub(this.name, this.definition, this.stubs, body, response), this.definition, (status, choice) => this.noteStub(status, choice), this.name);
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

  /** @internal */
  get expectedBody(): OperationMatch['body'] {
    return this.definition.match.body;
  }

  /** `async` on purpose: `changedDuringAct` throws synchronously, and a caller relying on `.catch()` would miss it. */
  async requests(): Promise<RecordedRequest[]> {
    return changedDuringAct<RecordedRequest[]>(this);
  }

  /** Outside any window. */
  all(): Promise<readonly RecordedRequest[]> {
    return recognisedCallsOf(this.definition, this.stubs);
  }

  /** @internal */
  nearMissesNote(): Promise<string | undefined> {
    return nearMissesNoteOf(this.definition, this.stubs);
  }

  protected entries(): Promise<readonly RecordedRequest[]> {
    return recognisedCallsOf(this.definition, this.stubs);
  }

  /** @internal The path wins over the query: two identical names are a declaration error, not a chance to guess. */
  parametersOf(request: RecordedRequest): Record<string, string> {
    return parametersOfRequest(this.definition, request);
  }

  /** @internal What a check of this operation compares: its route and query parameters apart, and its decoded body. */
  callOf(request: RecordedRequest): ReceivedCall<Exclude<Params, QueryNames>, QueryNames> {
    return callOfRequest(this.definition, request) as ReceivedCall<Exclude<Params, QueryNames>, QueryNames>;
  }
}

function readAsTrigger(name: string | undefined): Error {
  return new Error(`${name ?? 'This operation'} is a read: only a write the API accepts brings another answer in. Name a command in after().`);
}

/** An external API's operation: its mock server comes with the infra's `withExternalApis`. */
export function isApiOperation(value: unknown): boolean {
  return value instanceof Command || value instanceof Query;
}
