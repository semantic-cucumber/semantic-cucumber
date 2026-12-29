import { refuseEqualsFilter, refuseMatchesFilter } from '../body-filter-refusals';
import { deepMerged, type DeepPartial } from '../deep-merge';
import type { AfterWrite, ExternalApiDriver, RecordedRequest, StubDefinition } from '../external-api.driver';
import { servedFileFrom, type ServedFileOptions } from '../served-file';
import type { BodyConstraint, OperationDefinition, AnswerBody } from './operation-types';
import { baseResponse, bodyStubName, placedAndNoted, statusGiven, successStatusGiven, refuseBodyOfBodilessStatus, isBodiless, stubName, requiringAlso } from './stubs';
import { checkedParams, formerParamsForm, secondAnswer } from './params-stubber';

/** What the API does with a write: the next answer of the read, from the one it served and the write accepted. */
export type ReadRule<Response> = (served: Response, write: RecordedRequest) => Response;

export interface FollowingRead {
  readonly name: string;
  readonly definition: OperationDefinition;
  readonly stubs: () => ExternalApiDriver;
  readonly note: (status: number) => Promise<void>;
}

export type BringingWrite = AfterWrite['write'] & { readonly name: string; readonly stubs: () => ExternalApiDriver };

export const WRITE_STUBS: unique symbol = Symbol.for('@semantic-cucumber/write-stubs');

type Where<Params extends string> = Partial<Record<Params, string>>;

/**
 * Posed in the `Given`, before the act: the read answers as before until the write is accepted. A rule rather than the
 * state after the act keeps the `Given` free of the `When`'s data: the When alone says which photo leaves the album.
 * The read's own verbs, so that nothing a read can answer is out of reach once a write came.
 */
export class AfterWriteStubber<Params extends string, Response> {
  /** @internal */
  static of<Params extends string, Response>(read: FollowingRead, write: BringingWrite, body?: BodyConstraint, where: Where<Params> = {}): AfterWriteStubber<Params, Response> {
    return new AfterWriteStubber<Params, Response>(read, write, body, where);
  }

  /** Built by `Query.after`. */
  private constructor(
    private readonly read: FollowingRead,
    private readonly write: BringingWrite,
    private readonly body?: BodyConstraint,
    private readonly where: Where<Params> = {},
  ) {}

  /** `after(write).whenBody.matches({ … }).succeedsWith(…)`: only the reads that carry this body follow the write. */
  get whenBody(): AfterWriteBodyMatcher<Params, Response> {
    return AfterWriteBodyMatcher.of<Params, Response>(this.read, this.write, this.where);
  }

  /** `after(write).whenParams({ id }).succeedsWith(…)`: only the reads of these params follow the write. */
  whenParams(params: Where<Params>): AfterWriteStubber<Params, Response> {
    return AfterWriteStubber.of<Params, Response>(this.read, this.write, this.body, checkedParams(this.read.name, params) as Where<Params>);
  }

  // The rule's overload first: without a declared base, `Response` is `unknown`, which would swallow the function.
  succeedsWith(status: number, rule: ReadRule<Response>): Promise<void>;
  succeedsWith<Status extends number>(status: Status, body?: AnswerBody<Status, Response>): Promise<void>;
  succeedsWith(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw this.secondAnswer('succeedsWith');
    const status = successStatusGiven(this.read.name, 'succeedsWith', given[0]);
    const answer = given[1];
    refuseBodyOfBodilessStatus(this.read.name, status, answer);
    const body = answer === undefined && !isBodiless(status) ? baseResponse(this.read.definition) : answer;
    const placing = typeof answer === 'function' ? this.place({ status }, answer as ReadRule<unknown>) : this.place({ status, body });
    return placedAndNoted(placing, () => this.read.note(status));
  }

  /**
   * Touches the answer served before the write, as `merges` on the read does. Fixed when the same resource was stubbed,
   * which WireMock can serve; otherwise a rule, computed for each resource the read is asked.
   */
  merges(status: number, partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw this.secondAnswer('merges');
    const status = successStatusGiven(this.read.name, 'merges', given[0]);
    refuseBodyOfBodilessStatus(this.read.name, status, given[1]);
    const touched = (served: unknown): Response => deepMerged(served ?? {}, given[1] as DeepPartial<unknown>) as Response;
    const placed = this.read.stubs().placed(this.replaced());
    const general = this.body === undefined && Object.keys(this.where).length === 0;
    const placing = placed === undefined ? this.place({ status }, touched as ReadRule<unknown>, general) : this.place({ status, body: touched(placed) }, undefined, general);
    return placedAndNoted(placing, () => this.read.note(status));
  }

  succeedsWithFile(status: number, path: string, options?: ServedFileOptions): Promise<void>;
  succeedsWithFile(...given: unknown[]): Promise<void> {
    const status = successStatusGiven(this.read.name, 'succeedsWithFile', given[0]);
    const [, path, options] = given;
    if (typeof path !== 'string') throw formerParamsForm(this.read.name, 'succeedsWithFile');
    refuseBodyOfBodilessStatus(this.read.name, status, path);
    return placedAndNoted(this.place({ status, file: servedFileFrom(path, options as ServedFileOptions | undefined) }), () => this.read.note(status));
  }

  /** Answers this error status, with an optional body. */
  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    const status = statusGiven(this.read.name, given[0]);
    return placedAndNoted(this.place({ status, body: given[1] }), () => this.read.note(status));
  }

  /** Answers 503, the service is unavailable. */
  unavailable(): Promise<void>;
  unavailable(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.read.name, 'unavailable');
    return this.failsWith(503);
  }

  /** Answers 404, the resource does not exist. */
  unknownResource(): Promise<void>;
  unknownResource(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.read.name, 'unknownResource');
    return this.failsWith(404);
  }

  // Behind `whenParams`, a second answer is no former form: the params are written already.
  private secondAnswer(verb: string): Error {
    return Object.keys(this.where).length > 0 ? secondAnswer(this.read.name, verb) : formerParamsForm(this.read.name, verb);
  }

  /** The stub the read answers by until the write: the one placed by the same verb without `after`. */
  private replaced(): string {
    const bound = this.where as Readonly<Record<string, string>>;
    if (this.body === undefined) return stubName(this.read.name, bound);
    const named = bodyStubName(this.read.name, this.read.definition, this.body);
    return Object.keys(bound).length === 0 ? named : stubName(named, bound);
  }

  private place(response: StubDefinition['response'], rule?: ReadRule<unknown>, keepsPlace = false): Promise<void> {
    const replaces = this.replaced();
    const stubs = this.read.stubs();
    const { name: writeName, stubs: writeStubs, ...write } = this.write;
    const writeApi = writeStubs();
    if (serverOf(writeApi) !== serverOf(stubs)) return Promise.reject(onTwoServers(this.read.name, writeName));
    return stubs.stub({
      name: `${replaces}:after:${stubName(writeName, write.where ?? {})}`,
      match: this.body === undefined ? this.read.definition.match : requiringAlso(this.read.definition.match, this.body),
      where: this.where as Readonly<Record<string, string>>,
      response,
      ...(keepsPlace ? { keepsPlace } : {}),
      after: {
        write: { ...write, match: { ...write.match, path: writeApi.mount?.pathOnServer(write.match.path) ?? write.match.path } },
        replaces,
        ...(rule === undefined
          ? {}
          : { rule: (served, request) => rule(served ?? baseResponse(this.read.definition), writeApi.mount?.asDeclared(request) ?? request) }),
      },
    });
  }
}

function serverOf(api: ExternalApiDriver): ExternalApiDriver {
  return api.mount?.server ?? api;
}

function onTwoServers(read: string, write: string): Error {
  return new Error(
    `${read} cannot follow ${write}: the two are mocked on two mock servers, and neither sees the calls of the other. Mount both APIs on one server, or give after() a write of the same server.`,
  );
}

export class AfterWriteBodyMatcher<Params extends string, Response> {
  /** @internal */
  static of<Params extends string, Response>(read: FollowingRead, write: BringingWrite, where: Where<Params>): AfterWriteBodyMatcher<Params, Response> {
    return new AfterWriteBodyMatcher<Params, Response>(read, write, where);
  }

  /** Built by `AfterWriteStubber.whenBody`. */
  private constructor(
    private readonly read: FollowingRead,
    private readonly write: BringingWrite,
    // The params chosen before the body: dropped here, the answer would serve every resource.
    private readonly where: Where<Params>,
  ) {}

  equals(json: Record<string, unknown>): AfterWriteStubber<Params, Response> {
    refuseEqualsFilter(this.read.name, json);
    return AfterWriteStubber.of<Params, Response>(this.read, this.write, { equals: json }, this.where);
  }

  matches(...json: Record<string, unknown>[]): AfterWriteStubber<Params, Response> {
    refuseMatchesFilter(this.read.name, ...json);
    return AfterWriteStubber.of<Params, Response>(this.read, this.write, { matches: json }, this.where);
  }
}
