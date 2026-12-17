import { refuseInstantFilter } from '../body-match';
import { deepMerged, type DeepPartial } from '../deep-merge';
import { misnamedParameters } from '../route-template';
import type { ExternalApiDriver, RecordedRequest, StubDefinition } from '../external-api.driver';
import { stubAnswers, type StubbedRequest } from '../stub-match';
import type { StubbedResponse, OperationDefinition, BodyConstraint, ResponseBuilder } from './operation-types';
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
      : { name: bodyStubName(name, definition, choice.body), match: { method: definition.match.method, path: definition.match.path, body: choice.body }, response };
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

function mockStub(target: StubTarget, where: BoundParams, responseOrBuild: ResponseOrBuilder): Promise<void> {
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

export function succeedsStub(target: StubTarget, where: BoundParams, bodyOrBuild: ResponseBuilder<unknown> | undefined): Promise<void> {
  return mockStub(target, where, (prev) => ({ status: 200, body: successBody(target.definition, bodyOrBuild, prev) }));
}

/** A success given no body serves the base, when the operation declares one. */
function successBody(definition: OperationDefinition, bodyOrBuild: unknown, prev: unknown): unknown {
  if (typeof bodyOrBuild === 'function') return (bodyOrBuild as (p: unknown) => unknown)(prev);
  return bodyOrBuild === undefined ? baseResponse(definition) : bodyOrBuild;
}

/** A copy: a touch that mutates `prev` must not change the base the next scenario starts from. */
export function baseResponse(definition: OperationDefinition): unknown {
  return definition.response === undefined ? undefined : structuredClone(definition.response);
}

export async function succeedsWithFileStub(target: StubTarget, where: BoundParams, path: string, options?: ServedFileOptions): Promise<void> {
  return mockStub(target, where, { status: 200, file: servedFileFrom(path, options) });
}

export function mergesStub(target: StubTarget, where: BoundParams, partial: DeepPartial<unknown>): Promise<void> {
  return succeedsStub(target, where, (prev: unknown) => deepMerged(prev ?? {}, partial));
}

/**
 * The status a `failsWith` was given, from JavaScript, `any` or a `{string}` of the step: refused for what it is, never
 * taken for the params of a former form.
 */
export function statusGiven(operationName: string, status: unknown): number {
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
  return `${definition.stub ?? operationName}:body:${JSON.stringify(body)}`;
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
    match: { method: definition.match.method, path: definition.match.path, body },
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
  /** @internal — built by `whenBody`. */
  constructor(
    private readonly place: PlaceBody,
    private readonly body: BodyConstraint,
    private readonly definition: OperationDefinition,
    private readonly note: NoteBodyStub,
    private readonly operationName: string,
  ) {}

  /** As on the operation: the body may build on the one already placed for this request body, `prev => …`. */
  succeeds(build: (prev: Response) => Response): Promise<void>;
  succeeds(body?: Response): Promise<void>;
  succeeds(body?: ResponseBuilder<Response>): Promise<void> {
    return placedAndNoted(this.place(this.body, (prev) => ({ status: 200, body: successBody(this.definition, body, prev) })), () => this.note(200));
  }
  async succeedsWithFile(path: string, options?: ServedFileOptions): Promise<void> {
    const file = servedFileFrom(path, options);
    return placedAndNoted(this.place(this.body, { status: 200, file }), () => this.note(200));
  }
  /** As on the operation: builds on the response already placed for this request body, or else the base. */
  merges(partial: DeepPartial<Response>): Promise<void> {
    return this.succeeds((prev) => deepMerged((prev ?? {}) as Response, partial));
  }
  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    const status = statusGiven(this.operationName, given[0]);
    return placedAndNoted(this.place(this.body, { status, body: given[1] }), () => this.note(status, { body: this.body }));
  }
  unavailable(): Promise<void> {
    return this.failsWith(503);
  }
  unknownResource(): Promise<void> {
    return this.failsWith(404);
  }
}

export class BodyMatcher<Response = unknown> {
  /** @internal — returned by `whenBody`. */
  constructor(
    private readonly place: PlaceBody,
    private readonly definition: OperationDefinition,
    private readonly note: NoteBodyStub,
    private readonly operationName: string,
  ) {}

  equals(json: Record<string, unknown>): BodyStubber<Response> {
    refuseInstantFilter(this.operationName, json);
    return new BodyStubber<Response>(this.place, { equals: json }, this.definition, this.note, this.operationName);
  }
  contains(...json: Record<string, unknown>[]): BodyStubber<Response> {
    refuseInstantFilter(this.operationName, ...json);
    return new BodyStubber<Response>(this.place, { contains: json }, this.definition, this.note, this.operationName);
  }
}

/**
 * The name makes the resource: two `succeeds()` on `order-a` hit one mock, on two orders they place two. Sorted by name,
 * so the caller's writing order never makes two resources out of one.
 */
export function stubName(operation: string, where: Readonly<Record<string, string>>): string {
  const bound = Object.entries(where)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');

  return bound === '' ? `${operation}-scenario` : `${operation}-scenario-${bound}`;
}
