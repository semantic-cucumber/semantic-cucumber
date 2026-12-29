import { refuseEqualsFilter, refuseMatchesFilter } from '../body-filter-refusals';
import { writtenFilter } from '../body-match';
import { deepMerged, type DeepPartial } from '../deep-merge';
import { misnamedParameters } from '../route-template';
import type { ExternalApiDriver, RecordedRequest, StubDefinition } from '../external-api.driver';
import { stubAnswers, type StubbedRequest } from '../stub-match';
import type { StubbedResponse, OperationDefinition, BodyConstraint, ResponseBuilder, AnswerBody } from './operation-types';
import { servedFileFrom, type ServedFileOptions } from '../served-file';

type ResponseOrBuilder = StubbedResponse | ((prev: unknown) => StubbedResponse);

/** The params a stub answers for, as `whenParams` gives them: none answers every request. */
export type BoundParams = Readonly<Record<string, string>>;

/** What chose the requests of a stub: its params, or its request body. */
export interface StubChoice {
  readonly where?: BoundParams;
  readonly body?: BodyConstraint;
}

/**
 * The calls an outage served, judged by the rule the mock server follows (`stubAnswers`): a call of the route for
 * other params is answered by another stub, and never meets the outage.
 */
export function outageChoice(
  name: string,
  definition: OperationDefinition,
  choice: StubChoice | undefined,
): { readonly serves?: (request: unknown) => boolean; readonly selection?: string } {
  if (choice === undefined) return {};
  // The mock `mockStub` or `bodyStub` places for this choice, by the same name: its name is the outage's identity.
  const response = { status: 503 };
  const stub: StubDefinition =
    choice.body === undefined
      ? { name: stubName(name, choice.where ?? {}), match: definition.match, where: choice.where ?? {}, response }
      : { name: bodyStubName(name, definition, choice.body), match: requiringAlso(definition.match, choice.body), response };
  return { selection: stub.name, serves: (request) => stubAnswers(stub, stubbedRequestOf(request as RecordedRequest)) };
}

// A journal records the path the call took: any origin makes it an address the rule can read.
function stubbedRequestOf(request: RecordedRequest): StubbedRequest {
  return { method: request.method, url: new URL(request.url, 'http://recorded.invalid').href, headers: request.headers, body: request.bodyText };
}

/** The operation a stub is placed for. */
export interface StubTarget {
  readonly name: string;
  readonly definition: OperationDefinition;
  readonly stubs: () => ExternalApiDriver;
}

function mockStub(target: StubTarget, where: BoundParams, responseOrBuild: ResponseOrBuilder, keepsPlace = false): Promise<void> {
  const { name: operationName, definition } = target;
  const stubs = target.stubs();
  warnOfMisnamedParameters(operationName, definition.match.path, where);
  const name = stubName(operationName, where);
  // `prev`, the body already placed for this resource, lets `Given`s accumulate without module state.
  const response =
    typeof responseOrBuild === 'function' ? responseOrBuild(stubs.placed(name) ?? baseResponse(definition)) : responseOrBuild;

  return stubs.stub({
    name,
    priority: response.priority ?? 1,
    match: definition.match,
    where,
    response,
    ...(keepsPlace ? { keepsPlace } : {}),
  });
}

const warnedParameters = new Set<string>();

/**
 * A param the path does not name is a query parameter, which is what a caller meant most of the time: refusing it
 * would break those. Only a name that reads like a path parameter written otherwise is worth a word, once per run.
 */
function warnOfMisnamedParameters(operationName: string, path: string, where: BoundParams): void {
  for (const { bound, parameter } of misnamedParameters(path, where)) {
    const key = `${operationName} ${bound}`;
    if (warnedParameters.has(key)) continue;
    warnedParameters.add(key);
    process.stderr.write(
      `The mock of ${operationName} answers for the param ${bound}, which ${path} does not name: it is matched as a query parameter. Did you mean ${parameter}?\n`,
    );
  }
}

const BODILESS_STATUSES: ReadonlySet<number> = new Set([204, 205]);

export function isBodiless(status: number): boolean {
  return BODILESS_STATUSES.has(status);
}

function refuseNonInteger(operationName: string, verb: string, status: number): void {
  if (!Number.isInteger(status)) throw new Error(`${operationName}.${verb}() takes an integer status, not ${status}.`);
}

/** The status a success was given, from JavaScript, `any` or an `{int}` of the step. */
export function successStatusGiven(operationName: string, verb: string, status: unknown): number {
  if (typeof status !== 'number') throw new Error(`${operationName}.${verb}() takes the status to answer first, as a number: ${verb}(200, …).`);
  refuseNonInteger(operationName, verb, status);
  if (status < 200 || status > 299) throw new Error(`${operationName}.${verb}(${status}) is no success: write failsWith(${status}, …).`);
  return status;
}

export function refuseBodyOfBodilessStatus(operationName: string, status: number, body: unknown): void {
  if (BODILESS_STATUSES.has(status) && body !== undefined) throw new Error(`${operationName} cannot answer a body with a ${status}, which carries none.`);
}

export function succeedsStub(target: StubTarget, where: BoundParams, status: number, bodyOrBuild: ResponseBuilder<unknown> | undefined): Promise<void> {
  refuseBodyOfBodilessStatus(target.name, status, bodyOrBuild);
  return mockStub(target, where, (prev) => ({ status, body: successBody(target.definition, status, bodyOrBuild, prev) }), typeof bodyOrBuild === 'function' && Object.keys(where).length === 0);
}

/** A success given no body serves the base, when the operation declares one. */
function successBody(definition: OperationDefinition, status: number, bodyOrBuild: unknown, prev: unknown): unknown {
  if (BODILESS_STATUSES.has(status)) return undefined;
  if (typeof bodyOrBuild === 'function') return (bodyOrBuild as (p: unknown) => unknown)(prev);
  return bodyOrBuild === undefined ? baseResponse(definition) : bodyOrBuild;
}

/** A copy: a touch that mutates `prev` must not change the base the next scenario starts from. */
export function baseResponse(definition: OperationDefinition): unknown {
  return definition.response === undefined ? undefined : structuredClone(definition.response);
}

export async function succeedsWithFileStub(target: StubTarget, where: BoundParams, status: number, path: string, options?: ServedFileOptions): Promise<void> {
  refuseBodyOfBodilessStatus(target.name, status, path);
  return mockStub(target, where, { status, file: servedFileFrom(path, options) });
}

export function mergesStub(target: StubTarget, where: BoundParams, status: number, partial: DeepPartial<unknown>): Promise<void> {
  return succeedsStub(target, where, status, (prev: unknown) => deepMerged(prev ?? {}, partial));
}

/**
 * The status a `failsWith` was given, from JavaScript, `any` or a `{string}` of the step: refused for what it is, never
 * taken for the params of a former form.
 */
export function statusGiven(operationName: string, status: unknown): number {
  if (typeof status === 'number') refuseNonInteger(operationName, 'failsWith', status);
  if (typeof status === 'number' && status >= 200 && status <= 299) throw new Error(`${operationName}.failsWith(${status}) is a success: write succeedsWith(${status}, …).`);
  if (typeof status === 'number') return status;
  if (status === undefined) throw new Error(`${operationName}.failsWith() takes the status to answer.`);
  if (typeof status === 'string') throw new Error(`${operationName}.failsWith() takes its status as a number, not "${status}".`);
  throw new Error(`${operationName}.failsWith(where, …) is gone: write .whenParams(where).failsWith(…).`);
}

// A 5xx says the partner is down; a 4xx is an answer the application must handle.
export function isOutage(status: number): boolean {
  return status >= 500;
}

export function failsWithStub(target: StubTarget, where: BoundParams, status: number, body?: unknown): Promise<void> {
  return mockStub(target, where, { status, body });
}

export function bodyStubName(operationName: string, definition: OperationDefinition, body: BodyConstraint): string {
  return `${definition.stub ?? operationName}:body:${writtenFilter(body)}`;
}

export function requiringAlso(declared: StubDefinition['match'], chosen: BodyConstraint): StubDefinition['match'] {
  const matches = [...(declared.body?.matches ?? []), ...(chosen.matches ?? [])];
  return { ...declared, body: { ...declared.body, ...chosen, ...(matches.length === 0 ? {} : { matches }) } };
}

/** Named after the body, so two distinct bodies make two mocks and two equal ones replace each other. */
export function bodyStub(
  operationName: string,
  definition: OperationDefinition,
  stubs: ExternalApiDriver,
  body: BodyConstraint,
  responseOrBuild: ResponseOrBuilder,
): Promise<void> {
  const name = bodyStubName(operationName, definition, body);
  const response =
    typeof responseOrBuild === 'function' ? responseOrBuild(stubs.placed(name) ?? baseResponse(definition)) : responseOrBuild;
  return stubs.stub({
    name,
    match: requiringAlso(definition.match, body),
    response,
  });
}

// The call the step makes next must come after the mark of the operation, which noting it takes. Placed first, so
// that a stub refused synchronously throws before the operation is noted.
export function placedAndNoted(placing: Promise<void>, note: () => Promise<unknown>): Promise<void> {
  return Promise.all([placing, note()]).then(() => undefined);
}

type PlaceBody = (body: BodyConstraint, response: ResponseOrBuilder) => Promise<void>;

/** Called by the verb that ends the chain: only then is it known whether the stub answers or puts the operation down. */
type NoteBodyStub = (status: number, choice?: StubChoice) => Promise<void>;

export class BodyStubber<Response = unknown> {
  /** @internal */
  static of<Response = unknown>(place: PlaceBody, body: BodyConstraint, definition: OperationDefinition, note: NoteBodyStub, operationName: string): BodyStubber<Response> {
    return new BodyStubber<Response>(place, body, definition, note, operationName);
  }

  /** Built by `whenBody`. */
  private constructor(
    private readonly place: PlaceBody,
    private readonly body: BodyConstraint,
    private readonly definition: OperationDefinition,
    private readonly note: NoteBodyStub,
    private readonly operationName: string,
  ) {}

  /** As on the operation: the body may build on the one already placed for this request body, `prev => …`. */
  succeedsWith(status: number, build: (prev: Response) => Response): Promise<void>;
  succeedsWith<Status extends number>(status: Status, body?: AnswerBody<Status, Response>): Promise<void>;
  succeedsWith(status: number, body?: unknown): Promise<void> {
    const given = successStatusGiven(this.operationName, 'succeedsWith', status);
    refuseBodyOfBodilessStatus(this.operationName, given, body);
    return placedAndNoted(this.place(this.body, (prev) => ({ status: given, body: successBody(this.definition, given, body, prev) })), () => this.note(given));
  }
  async succeedsWithFile(status: number, path: string, options?: ServedFileOptions): Promise<void> {
    const given = successStatusGiven(this.operationName, 'succeedsWithFile', status);
    refuseBodyOfBodilessStatus(this.operationName, given, path);
    const file = servedFileFrom(path, options);
    return placedAndNoted(this.place(this.body, { status: given, file }), () => this.note(given));
  }
  /** As on the operation: builds on the response already placed for this request body, or else the base. */
  merges(status: number, partial: DeepPartial<Response>): Promise<void> {
    const given = successStatusGiven(this.operationName, 'merges', status);
    return this.succeedsWith(given, (prev) => deepMerged((prev ?? {}) as Response, partial));
  }
  /** Answers this error status, with an optional body. */
  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    const status = statusGiven(this.operationName, given[0]);
    return placedAndNoted(this.place(this.body, { status, body: given[1] }), () => this.note(status, { body: this.body }));
  }
  /** Answers 503, the service is unavailable. */
  unavailable(): Promise<void> {
    return this.failsWith(503);
  }
  /** Answers 404, the resource does not exist. */
  unknownResource(): Promise<void> {
    return this.failsWith(404);
  }
}

export class BodyMatcher<Response = unknown> {
  /** @internal */
  static of<Response = unknown>(place: PlaceBody, definition: OperationDefinition, note: NoteBodyStub, operationName: string): BodyMatcher<Response> {
    return new BodyMatcher<Response>(place, definition, note, operationName);
  }

  /** Returned by `whenBody`. */
  private constructor(
    private readonly place: PlaceBody,
    private readonly definition: OperationDefinition,
    private readonly note: NoteBodyStub,
    private readonly operationName: string,
  ) {}

  equals(json: Record<string, unknown>): BodyStubber<Response> {
    refuseEqualsFilter(this.operationName, json);
    return BodyStubber.of<Response>(this.place, { equals: json }, this.definition, this.note, this.operationName);
  }
  matches(...json: Record<string, unknown>[]): BodyStubber<Response> {
    refuseMatchesFilter(this.operationName, ...json);
    return BodyStubber.of<Response>(this.place, { matches: json }, this.definition, this.note, this.operationName);
  }
}

/**
 * The name makes the resource: two `succeedsWith()` on `order-a` hit one mock, on two orders they place two. Sorted by name,
 * so the caller's writing order never makes two resources out of one.
 */
export function stubName(operation: string, where: Readonly<Record<string, string>>): string {
  const bound = Object.entries(where)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');

  return bound === '' ? `${operation}-scenario` : `${operation}-scenario-${bound}`;
}
