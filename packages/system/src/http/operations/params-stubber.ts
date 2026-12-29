import type { DeepPartial } from '../deep-merge';
import type { ServedFileOptions } from '../served-file';
import type { Command } from './operation';
import type { AnswerBody, ResponseBuilder } from './operation-types';
import { failsWithStub, placedAndNoted, mergesStub, statusGiven, succeedsStub, succeedsWithFileStub, successStatusGiven, type BoundParams, type StubChoice, type StubTarget } from './stubs';

/** Called by the verb that places the stub: only then is it known whether it answers or puts the operation down. */
export type NoteStub = (status: number, choice?: StubChoice) => Promise<void>;

/**
 * The requests a stub answers, chosen by their params before the verb says the answer: two objects in a row, the
 * params and the body, could not be told apart, and a stub meant for one resource answered them all.
 */
export class ParamsStubber<Params extends string, Response> {
  /** @internal — through `whenParams`. */
  constructor(
    private readonly target: StubTarget,
    /** @internal */
    readonly params: BoundParams,
    private readonly note: NoteStub,
  ) {}

  // The builder's overload first: without a declared base, `Response` is `unknown`, which would swallow the function
  // and leave `prev` implicitly `any`.
  succeedsWith(status: number, build: (prev: Response) => Response): Promise<void>;
  succeedsWith<Status extends number>(status: Status, body?: AnswerBody<Status, Response>): Promise<void>;
  succeedsWith(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw secondAnswer(this.target.name, 'succeedsWith');
    const status = successStatusGiven(this.target.name, 'succeedsWith', given[0]);
    return placedAndNoted(succeedsStub(this.target, this.params, status, given[1] as ResponseBuilder<unknown> | undefined), () => this.note(status));
  }

  /** A file in place of a body: its path from the root of the project, its type told by its extension. */
  succeedsWithFile(status: number, path: string, options?: ServedFileOptions): Promise<void> {
    const given = successStatusGiven(this.target.name, 'succeedsWithFile', status);
    return placedAndNoted(succeedsWithFileStub(this.target, this.params, given, path, options), () => this.note(given));
  }

  /** Builds on the response already placed for the same params, or else the base. */
  merges(status: number, partial: DeepPartial<Response>): Promise<void>;
  merges(...given: unknown[]): Promise<void> {
    if (given.length > 2) throw secondAnswer(this.target.name, 'merges');
    const status = successStatusGiven(this.target.name, 'merges', given[0]);
    return placedAndNoted(mergesStub(this.target, this.params, status, given[1] as DeepPartial<unknown>), () => this.note(status));
  }

  /** Answers this error status, with an optional body. */
  failsWith(status: number, body?: unknown): Promise<void>;
  failsWith(...given: unknown[]): Promise<void> {
    const status = statusGiven(this.target.name, given[0]);
    // Every request of the route chosen: an outage of the whole operation, met by any of its calls.
    return placedAndNoted(failsWithStub(this.target, this.params, status, given[1]), () => this.note(status, Object.keys(this.params).length === 0 ? undefined : { where: this.params }));
  }

  /** Answers 404, the resource does not exist. */
  unknownResource(): Promise<void> {
    return this.failsWith(404);
  }

  /** Answers 503, the service is unavailable. */
  unavailable(): Promise<void> {
    return this.failsWith(503);
  }
}

export const FOLLOWED_WRITE: unique symbol = Symbol.for('@semantic-cucumber/followed-write');

/** The params of a write, which `after(write.whenParams(…))` follows: a command's, never a read's. */
export class CommandParamsStubber<Params extends string, Response, QueryNames extends string = never> extends ParamsStubber<Params, Response> {
  /** @internal — through `Command.whenParams`. */
  constructor(
    target: StubTarget,
    params: BoundParams,
    note: NoteStub,
    command: Command<Params, QueryNames, Response>,
  ) {
    super(target, params, note);
    this[FOLLOWED_WRITE] = command;
  }

  // Left in the published declarations: it alone tells a command's params from a read's, which `after` refuses.
  readonly [FOLLOWED_WRITE]: Command<Params, QueryNames, Response>;
}

/** Refused before anything is placed, the value naming what is missing. */
export function checkedParams(operationName: string, params: Readonly<Record<string, string | undefined>>): BoundParams {
  const names = Object.keys(params);
  if (names.length === 0) throw new Error(`${operationName}.whenParams({}) chooses no request: remove .whenParams().`);
  const unset = names.find((name) => params[name] === undefined);
  if (unset !== undefined) throw new Error(`${operationName}.whenParams() gives ${unset} no value: a stub for undefined would answer every request.`);
  return params as BoundParams;
}

/** A second answer behind `whenParams`, from JavaScript or `any`: it would serve the params as the body. */
export function secondAnswer(operationName: string, verb: string): Error {
  return new Error(`${operationName}.whenParams(…).${verb}() takes the answer alone: the params are chosen already.`);
}

/** A former form read at run time, from JavaScript or `any`: told at once rather than taken for a body. */
export function formerParamsForm(operationName: string, verb: string): Error {
  return new Error(`${operationName}.${verb}(where, …) is gone: write .whenParams(where).${verb}(…).`);
}
