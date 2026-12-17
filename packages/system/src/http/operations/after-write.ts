import { refuseInstantFilter } from '../body-match';
import { deepMerged, type DeepPartial } from '../deep-merge';
import type { AfterWrite, ExternalApiDriver, RecordedRequest, StubDefinition } from '../external-api.driver';
import { servedFileFrom, type ServedFileOptions } from '../served-file';
import type { BodyConstraint, OperationDefinition } from './operation-types';
import { baseResponse, bodyStubName, placedAndNoted, statusGiven, stubName } from './stubs';
import { checkedParams, formerParamsForm, secondAnswer } from './params-stubber';

/** What the API does with a write: the next answer of the read, from the one it served and the write accepted. */
export type ReadRule<Response> = (served: Response, write: RecordedRequest) => Response;

/** @internal — the read `after` belongs to. */
export interface FollowingRead {
  readonly name: string;
  readonly definition: OperationDefinition;
  readonly stubs: () => ExternalApiDriver;
  readonly note: (status: number) => Promise<void>;
}

/** @internal — the write that brings the answer in. */
export type BringingWrite = AfterWrite['write'] & { readonly name: string };

type Where<Params extends string> = Partial<Record<Params, string>>;

/**
 * Posed in the `Given`, before the act: the read answers as before until the write is accepted. A rule rather than the
 * state after the act keeps the `Given` free of the `When`'s data: the When alone says which photo leaves the album.
 * The read's own verbs, so that nothing a read can answer is out of reach once a write came.
 */
export class AfterWriteStubber<Params extends string, Response> {
  /** @internal — through `Query.after`. */
  constructor(
    private readonly read: FollowingRead,
    private readonly write: BringingWrite,
    private readonly body?: BodyConstraint,
    private readonly where: Where<Params> = {},
  ) {}

  /** `after(write).whenBody.contains({ … }).succeeds(…)`: only the reads that carry this body follow the write. */
  get whenBody(): AfterWriteBodyMatcher<Params, Response> {
    return new AfterWriteBodyMatcher<Params, Response>(this.read, this.write, this.where);
  }

  /** `after(write).whenParams({ id }).succeeds(…)`: only the reads of these params follow the write. */
  whenParams(params: Where<Params>): AfterWriteStubber<Params, Response> {
    return new AfterWriteStubber<Params, Response>(this.read, this.write, this.body, checkedParams(this.read.name, params) as Where<Params>);
  }

  // The rule's overload first: without a declared base, `Response` is `unknown`, which would swallow the function.
  succeeds(rule: ReadRule<Response>): Promise<void>;
  succeeds(body?: Response): Promise<void>;
  succeeds(...given: unknown[]): Promise<void> {
    if (given.length > 1) throw this.secondAnswer('succeeds');
    const [answer] = given;
    const placing =
      typeof answer === 'function'
        ? this.place({ status: 200 }, answer as ReadRule<unknown>)
        : this.place({ status: 200, body: answer === undefined ? baseResponse(this.read.definition) : answer });
    return placedAndNoted(placing, () => this.read.note(200));
  }

  /**
   * Touches the answer served before the write, as `merges` on the read does. Fixed when the same resource was stubbed,
   * which WireMock can serve; otherwise a rule, computed for each resource the read is asked.
   */
  merges(partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 1) throw this.secondAnswer('merges');
    const touched = (served: unknown): Response => deepMerged(served ?? {}, given[0] as DeepPartial<unknown>) as Response;
    const placed = this.read.stubs().placed(this.replaced());
    return placed === undefined ? this.succeeds(touched) : this.succeeds(touched(placed));
  }

  succeedsWithFile(path: string, options?: ServedFileOptions): Promise<void>;
  succeedsWithFile(...given: unknown[]): Promise<void> {
    const [path, options] = given;
    if (typeof path !== 'string') throw formerParamsForm(this.read.name, 'succeedsWithFile');
    return placedAndNoted(this.place({ status: 200, file: servedFileFrom(path, options as ServedFileOptions | undefined) }), () => this.read.note(200));
  }

  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    const status = statusGiven(this.read.name, given[0]);
    return placedAndNoted(this.place({ status, body: given[1] }), () => this.read.note(status));
  }

  unavailable(): Promise<void>;
  unavailable(...given: unknown[]): Promise<void> {
    if (given.length > 0) throw formerParamsForm(this.read.name, 'unavailable');
    return this.failsWith(503);
  }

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

  private place(response: StubDefinition['response'], rule?: ReadRule<unknown>): Promise<void> {
    const replaces = this.replaced();
    const stubs = this.read.stubs();
    const { name: writeName, ...write } = this.write;
    return stubs.stub({
      name: `${replaces}:after:${stubName(writeName, write.where ?? {})}`,
      match: this.body === undefined ? this.read.definition.match : { ...this.read.definition.match, body: this.body },
      where: this.where as Readonly<Record<string, string>>,
      response,
      after: {
        write,
        replaces,
        ...(rule === undefined ? {} : { rule: (served, request) => rule(served ?? baseResponse(this.read.definition), request) }),
      },
    });
  }
}

export class AfterWriteBodyMatcher<Params extends string, Response> {
  /** @internal — through `AfterWriteStubber.whenBody`. */
  constructor(
    private readonly read: FollowingRead,
    private readonly write: BringingWrite,
    // The params chosen before the body: dropped here, the answer would serve every resource.
    private readonly where: Where<Params>,
  ) {}

  equals(json: Record<string, unknown>): AfterWriteStubber<Params, Response> {
    refuseInstantFilter(this.read.name, json);
    return new AfterWriteStubber<Params, Response>(this.read, this.write, { equals: json }, this.where);
  }

  contains(...json: Record<string, unknown>[]): AfterWriteStubber<Params, Response> {
    refuseInstantFilter(this.read.name, ...json);
    return new AfterWriteStubber<Params, Response>(this.read, this.write, { contains: json }, this.where);
  }
}
