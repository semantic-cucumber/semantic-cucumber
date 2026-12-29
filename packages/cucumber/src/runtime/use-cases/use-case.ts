import type { Actor } from '../actors/actor';
import { refuseBackActorOnAScreen, type UIActor } from '../actors/actor-acts';
import { presentForRequest } from '../actors/authentication';
import { displayedRoute, httpClientFor, type HttpClient, type HttpResponse, type HttpRoute } from '../systems/http-client';
import { localeOf } from '../../vocabulary/locale/actor-locale';
import { isEmptyResponseBody } from './response-emptiness';
import type { Message } from './event';
import type { TriggeredByMessage } from '../systems/event-transport';
import { accessesSaid, HTTP_ACCESSES, type HttpAccess } from '../../vocabulary/outcome-kind';
import { uiOpenings } from './ui-openings';
import { screenAccess } from '../front/screen-access';

/**
 * The `description` is model data, not a label: it turns a matrix from "POST /v1/shipments" into "Book a
 * shipment".
 */
export interface UseCaseBehaviour<I, R> {
  readonly description: string;
  readonly exec: (actor: Actor, input: I) => R | Promise<R>;
  /** The event of its `message` entry, when a message triggers it. */
  readonly message?: Message<unknown>;
  /** The trigger it plays, and the use case it is a trigger of, when several endpoints serve that use case. */
  readonly trigger?: string;
  readonly of?: UseCase<never, never>;
  readonly emptyWhen?: (body: unknown) => boolean;
}

/** Any use case, whatever it takes and returns: what a journal or a list of use cases holds. */
export type AnyUseCase = UseCase<never, unknown>;

/** Immutable: its results live in the actor that performs it, and end with its scenario. */
export class UseCase<I = never, R = unknown> {
  protected constructor(private readonly definition: UseCaseBehaviour<I, R>) {}

  static define<R, I = void>(definition: UseCaseBehaviour<I, R>): UseCase<I, R> {
    return new UseCase(definition);
  }

  get description(): string {
    return this.definition.description;
  }

  get message(): Message<unknown> | undefined {
    return this.definition.message;
  }

  get trigger(): string | undefined {
    return this.definition.trigger;
  }

  /** The use case this one is a trigger of: what an actor played through a trigger, it played of the use case too. */
  get of(): UseCase<never, never> | undefined {
    return this.definition.of;
  }

  /**
   * Undefined when nothing says what the act let out: no HTTP response, or no body, which may as well be a body the
   * transport dropped, a document it did not read, as no byte sent.
   */
  emptyResponseOf(result: unknown): boolean | undefined {
    if (!isHttpResponse(result) || result.body === undefined) return undefined;
    return (this.definition.emptyWhen ?? isEmptyResponseBody)(result.body);
  }

  /**
   * Goes through `actor.performs(…)`, which logs the call. Left in the published declarations all the same: the only
   * member carrying `I` and `R`, which `performs` infers from a use case a message triggers too.
   */
  run(actor: Actor, input: I): R | Promise<R> {
    return this.definition.exec(actor, input);
  }
}

type IsAny<T> = 0 extends 1 & T ? true : false;

/**
 * What `performs` takes after the use case: nothing when its exec declares no input, the input otherwise, even one
 * whose keys are all optional. `any` and `never` are told apart first: read as "no input", they would let an untyped
 * exec, or a use case held without the type of its input, be called with nothing.
 */
export type InputOf<I> = IsAny<I> extends true ? [input: I] : [I] extends [never] ? [input: never] : [I] extends [void] ? [] : [input: I];

/**
 * How a use case is triggered over HTTP: the route belongs to the service under test, so it is declared here. The
 * `route` is a declared fact, read statically: it serves the route coverage, whatever the `exec` writes.
 */
export interface HttpEntry<I, R, P extends string = string> {
  readonly route: HttpRoute & { readonly path: P };
  /**
   * Who may call the route: `authenticated` when a caller needs a token, `public` when nobody does, `login` for the
   * route that takes credentials. Required: nothing written having meant "protected" without anyone deciding
   * it. Read statically, like the route: it sets the cases the use case is expected to cover.
   */
  readonly access: HttpAccess;
  /**
   * Receives an `http` bound to the route and to the credentials of the actor who performs, then the input the step
   * passed. Never the actor: whoever plays it, the application decides who may.
   */
  readonly exec: (http: HttpClient<P>, input: I) => R | Promise<R>;
  /**
   * When a response that holds nothing of someone else is not empty by the default rule (`null`, `""`, no byte, `[]`, an
   * object of empty fields or of a single empty list), as an envelope `{ results: [], size: 0 }`: a read of
   * someone else's resource answering it is then neutralised rather than a possible leak.
   */
  readonly emptyWhen?: (body: BodyOf<R>) => boolean;
}

// A trigger table types its entries `any`: `unknown` there would refuse every callback reading the body.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BodyOf<R> = 0 extends 1 & R ? any : Awaited<R> extends HttpResponse<infer B> ? B : unknown;

/**
 * A use case is what the service does; a request and a message are two ways to trigger it. The folder gives
 * its domain.
 */
export interface UseCaseDefinition<I, R, P extends string = string> {
  readonly description: string;
  readonly http: HttpEntry<I, R, P>;
}

/**
 * How a use case of the screen is triggered: gestures of the actor, starting with `actor.open(<page>)`. No client comes
 * first, unlike `http`: the gestures go through the actor.
 */
export interface UiEntry<I, R> {
  /** Who may play it, as for a route: it sets the cases the use case is expected to cover. */
  readonly access: HttpAccess;
  /**
   * Receives the actor who makes the gestures, then the input the step passed. The actor is the library's `UIActor`, a
   * class of the project with members of its own being refused: whoever plays it, the application decides who may, and
   * what the exec needs of them comes through the input.
   */
  readonly exec: (actor: UIActor, input: I) => R | Promise<R>;
}

export interface UiUseCaseDefinition<I, R> {
  readonly description: string;
  readonly ui: UiEntry<I, R>;
}

/** A use case a message triggers: it names the event, declared once by its producer (`Messages.create`). */
export interface MessageEntry<Payload> {
  readonly message: Message<Payload>;
}

/**
 * What only a message triggers: no actor performs it, a `When.MessageReceived` delivers its event. Its result is
 * `unknown`: `never` would let what `resultOf` hands back of it cross any assertion unchecked.
 */
export type MessageUseCase<Payload> = UseCase<never, unknown> & TriggeredByMessage<Payload>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyHttpEntry = HttpEntry<any, any, any>;

/** The endpoints of a use case several of them serve, each a complete trigger, by its name. */
export type HttpTriggers = Readonly<Record<string, AnyHttpEntry>>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyUiEntry = UiEntry<any, any>;

/** The ways the screen offers to play one use case, each a complete trigger, by its name. */
export type UiTriggers = Readonly<Record<string, AnyUiEntry>>;

type AnyTriggers = HttpTriggers | UiTriggers;

export interface TriggersDefinition<T extends HttpTriggers> {
  readonly description: string;
  readonly http: T;
}

type RoutePaths = Readonly<Record<string, string>>;

// `T` stays unconstrained and the paths are inferred apart: a table typed by `T` alone checks no parameter, silently.
type CheckedTriggers<P extends RoutePaths, T> = {
  readonly description: string;
  readonly http: { readonly [K in keyof P]: HttpEntry<any, any, P[K] & string> } & T;
};

type Triggers<T> = T extends HttpTriggers ? T : never;

export interface UiTriggersDefinition<T extends UiTriggers> {
  readonly description: string;
  readonly ui: T;
}

/** What the step passes to an exec, read from the parameters that follow its tool: nothing, or the one input. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type InputOfParameters<P extends unknown[]> = P extends [] ? void : P extends [infer I] ? I : P extends [(infer I)?] ? I | undefined : any;

/** The use case one trigger plays: its input and its result are those of its exec. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TriggerUseCase<E> = E extends { readonly exec: (tool: any, ...input: infer P) => infer R } ? UseCase<InputOfParameters<P>, Awaited<R>> : never;

/** What any of its triggers returns: what `actor.resultOf(useCase)` finds, whichever trigger was played. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ResultOfTriggers<T extends AnyTriggers> = { [K in keyof T]: TriggerUseCase<T[K]> extends UseCase<any, infer R> ? R : never }[keyof T];

/** A use case several endpoints serve: an actor plays one of its triggers, never the use case itself. */
export class UseCaseOfTriggers<T extends AnyTriggers = HttpTriggers> extends UseCase<never, never> {
  private readonly byName = new Map<string, UseCase<unknown, unknown>>();

  constructor(description: string, entries: T, execOf: (entry: T[keyof T]) => (actor: Actor, input: unknown) => unknown, message?: Message<unknown>) {
    const names = Object.keys(entries);
    super({
      description,
      ...(message === undefined ? {} : { message }),
      exec: () => {
        throw severalTriggers(description, names);
      },
    });
    for (const [name, entry] of Object.entries(entries)) {
      const emptyWhen = (entry as { readonly emptyWhen?: (body: unknown) => boolean }).emptyWhen;
      this.byName.set(name, UseCase.define({ description, trigger: name, of: this, exec: execOf(entry as T[keyof T]), ...(emptyWhen === undefined ? {} : { emptyWhen }) }));
    }
  }

  get triggers(): readonly (keyof T & string)[] {
    return [...this.byName.keys()];
  }

  by<K extends keyof T & string>(name: K): TriggerUseCase<T[K]> {
    const trigger = this.byName.get(name);
    if (trigger === undefined) throw unknownTrigger(this.description, name, this.triggers);
    return trigger as unknown as TriggerUseCase<T[K]>;
  }
}

/** The use cases of the application, played by `When.ActorPerforms` or triggered by a message. */
export const UseCases = {
  /**
   * Declares what the service or the screen does, and how it is triggered. An `http` or `ui` entry may also be a table
   * of named triggers, chosen with `.by(name)`.
   *
   * ```ts
   * // http: a route of the service. `access` is 'public', 'authenticated' or 'login'.
   * UseCases.create({ description: 'Place an order', http: { route: { method: 'POST', path: '/orders' },
   *   access: 'authenticated', exec: (http, order: Order) => http.call({ body: order }) } });
   * // ui: gestures of the actor on the screen.
   * UseCases.create({ description: 'Add to the cart', ui: { access: 'public', exec: async (customer, sku: string) => {
   *   await customer.open(ProductPage, { sku });
   *   await customer.click(ProductPage.addToCart);
   * } } });
   * // message: only a message triggers it, no actor performs it.
   * UseCases.create({ description: 'Ship a paid order', message: orderPaid });
   * ```
   */
  create: createUseCase as {
    /** A use case triggered by a route of the service. `exec: (http, order: Order) => http.call({ body: order })`. A `message` also triggers it. */
    <R, I = void, Payload = unknown, const P extends string = string>(definition: UseCaseDefinition<I, R, P> & MessageEntry<Payload>): UseCase<I, R> & TriggeredByMessage<Payload>;
    /** A use case triggered by a route of the service. `exec: (http, order: Order) => http.call({ body: order })` */
    <R, I = void, const P extends string = string>(definition: UseCaseDefinition<I, R, P>): UseCase<I, R>;
    // The next two only answer a type argument written by hand: inferred, `T` is `never` and no table fits.
    /** Several routes serve this use case, one named trigger each, chosen with `.by(name)`. A `message` also triggers it. */
    <T extends HttpTriggers = never, Payload = never>(definition: TriggersDefinition<NoInfer<T>> & MessageEntry<NoInfer<Payload>>): UseCaseOfTriggers<T> & TriggeredByMessage<Payload>;
    /** Several routes serve this use case, one named trigger each, chosen with `.by(name)`. */
    <T extends HttpTriggers = never>(definition: TriggersDefinition<NoInfer<T>>): UseCaseOfTriggers<T>;
    /** Several routes serve this use case, one named trigger each, chosen with `.by(name)`. A `message` also triggers it. */
    <const P extends RoutePaths, T, Payload>(definition: CheckedTriggers<P, T> & MessageEntry<Payload>): UseCaseOfTriggers<Triggers<T>> & TriggeredByMessage<Payload>;
    /** Several routes serve this use case, one named trigger each, chosen with `.by(name)`. */
    <const P extends RoutePaths, T>(definition: CheckedTriggers<P, T>): UseCaseOfTriggers<Triggers<T>>;
    /** A use case of the screen. `exec: async (customer) => customer.click(CartPage.order)` */
    <R, I = void>(definition: UiUseCaseDefinition<I, R>): UseCase<I, R>;
    /** Several ways on the screen, one named trigger each, chosen with `.by(name)`. */
    <T extends UiTriggers>(definition: UiTriggersDefinition<T>): UseCaseOfTriggers<T>;
    /** Triggered by a message only, no actor performs it. `{ description: 'Ship a paid order', message: orderPaid }` */
    <Payload>(definition: { readonly description: string } & MessageEntry<Payload>): MessageUseCase<Payload>;
  },
};

const triggeredByEvent = new Map<string, string[]>();

/** The descriptions of the use cases whose `message` is this event, in their order of declaration. */
function useCasesTriggeredBy(event: string): readonly string[] {
  return triggeredByEvent.get(event) ?? [];
}

/** For the tests, which must not leak into one another. */
export function forgetUseCases(): void {
  triggeredByEvent.clear();
}

function createUseCase(
  definition: {
    readonly description: string;
    readonly http?: AnyHttpEntry | HttpTriggers;
    readonly ui?: AnyUiEntry | UiTriggers;
    readonly message?: Message<unknown>;
  },
): UseCase<unknown, unknown> {
  const { http, ui, message, description } = definition;
  if (ui !== undefined) return createUiUseCase(description, ui, http !== undefined || message !== undefined);
  if (http === undefined && message === undefined) throw noEntry(description);
  if (message !== undefined) triggeredByEvent.set(message.name, [...useCasesTriggeredBy(message.name), description]);
  if (http !== undefined && isTriggerTable(http)) {
    for (const [name, entry] of Object.entries(http)) refuseIncompleteEntry(description, entry, name);
    return new UseCaseOfTriggers(description, http, httpExecOf, message) as unknown as UseCase<unknown, unknown>;
  }
  if (http !== undefined) refuseIncompleteEntry(description, http);
  return UseCase.define({
    description,
    ...(message === undefined ? {} : { message }),
    ...(http?.emptyWhen === undefined ? {} : { emptyWhen: http.emptyWhen }),
    exec: (actor: Actor, input: unknown) => {
      if (http === undefined) throw triggeredByMessageOnly(description);
      return httpExecOf(http)(actor, input);
    },
  });
}

function createUiUseCase(description: string, ui: AnyUiEntry | UiTriggers, alsoAnotherEntry: boolean): UseCase<unknown, unknown> {
  if (alsoAnotherEntry) throw screenAndRoute(description);
  if (isTriggerTable(ui)) {
    for (const [name, entry] of Object.entries(ui)) refuseUnsaidAccess(description, entry, name);
    refuseMixedAccesses(description, ui);
    return new UseCaseOfTriggers(description, ui, uiExecOf(description)) as unknown as UseCase<unknown, unknown>;
  }
  refuseUnsaidAccess(description, ui);
  return UseCase.define({ description, exec: uiExecOf(description)(ui) });
}

function isHttpResponse(result: unknown): result is HttpResponse {
  return typeof result === 'object' && result !== null && typeof (result as { status?: unknown }).status === 'number' && 'body' in result;
}

function isTriggerTable<E extends AnyHttpEntry | AnyUiEntry>(entry: E | Readonly<Record<string, E>>): entry is Readonly<Record<string, E>> {
  return typeof (entry as { exec?: unknown }).exec !== 'function';
}

function uiExecOf(description: string): (entry: AnyUiEntry) => (actor: Actor, input: unknown) => unknown {
  return (entry) => async (actor, input) => {
    refuseBackActorOnAScreen(actor, description);
    if (entry.access === 'login') await screenAccess.beginSignIn(actor);
    return uiOpenings.during(actor, description, () => entry.exec(actor, input));
  };
}

function refuseUnsaidAccess(description: string, entry: AnyUiEntry, trigger?: string): void {
  if (HTTP_ACCESSES.includes(entry.access)) return;
  const named = trigger === undefined ? '' : ` through its trigger ${trigger}`;
  throw new Error(`The use case "${description}" does not say who may play it${named}: write access: ${accessesSaid(HTTP_ACCESSES)}.`);
}

function refuseMixedAccesses(description: string, entries: UiTriggers): void {
  if (new Set(Object.values(entries).map((entry) => entry.access)).size < 2) return;
  const said = Object.entries(entries).map(([name, entry]) => `${name} ${entry.access}`);
  throw new Error(
    `The use case "${description}" gives its entries different accesses (${said.join(', ')}). Give every entry the same access, since a gesture has one whichever way the actor reaches it.`,
  );
}

function screenAndRoute(description: string): Error {
  return new Error(`The use case "${description}" has both an http and a ui entry: a front and a back use case are two use cases.`);
}

function httpExecOf(entry: AnyHttpEntry): (actor: Actor, input: unknown) => unknown {
  return (actor, input) => entry.exec(httpClientFor(entry.route, () => presentForRequest(actor), () => localeOf(actor)), input);
}

function refuseIncompleteEntry(description: string, entry: AnyHttpEntry, trigger?: string): void {
  const route = (entry.route ?? {}) as Partial<HttpRoute>;
  const missing = typeof route.method !== 'string' ? 'method' : typeof route.path !== 'string' ? 'path' : undefined;
  if (missing !== undefined) {
    const named = trigger === undefined ? 'a route' : `the route of its trigger ${trigger}`;
    throw new Error(`The use case "${description}" declares ${named} without its ${missing}: write route: { method: 'GET', path: '/…' }.`);
  }
  if (!HTTP_ACCESSES.includes(entry.access)) throw undeclaredAccess(description, entry.route, trigger);
}

function severalTriggers(description: string, triggers: readonly string[]): Error {
  return new Error(`The use case "${description}" has several triggers (${triggers.join(', ')}): choose one with .by('<name>').`);
}

function unknownTrigger(description: string, name: string, triggers: readonly string[]): Error {
  return new Error(`The use case "${description}" has no trigger "${name}": its triggers are ${triggers.join(', ')}.`);
}

function triggeredByMessageOnly(description: string): Error {
  return new Error(
    // night-review:start message-rename
    `The use case "${description}" is triggered by a message, not by an actor: deliver its message with incoming.deliver(<message>, payload) in a When.MessageReceived, ` +
      'and tag the scenario @use-case:<its name>.',
    // night-review:end
  );
}

function noEntry(description: string): Error {
  return new Error(
    // night-review:start message-rename
    `The use case "${description}" says no way to trigger it: give it an http section (route, access, exec), a ui section (access, exec) or a message (declared with Messages.create).`,
    // night-review:end
  );
}

function undeclaredAccess(description: string, route: HttpRoute, trigger?: string): Error {
  const called = trigger === undefined ? displayedRoute(route) : `${displayedRoute(route)} (its trigger ${trigger})`;
  return new Error(`The use case "${description}" does not say who may call ${called}: write access: ${accessesSaid(HTTP_ACCESSES)}.`);
}

/**
 * Also a guard: a `Then.Result` on an event makes no sense, and since an event does not go through `performs`
 * the phrase fails here, so the message names that cause rather than suggest a forgotten When.
 */
export function nothingPerformed(actorName: string | undefined): Error {
  return new Error(
    // night-review:start message-rename
    `${actorName === undefined ? 'No use case was played' : `"${actorName}" played no use case`} in this scenario. A Then observes ` +
      'the act the When produced — check that the When comes first, and that it goes ' +
      'through a declared use case by performs, which a When that calls the application itself does not, nor a ' +
      'When.ActorInteractsWithUI, made of gestures only. A phrase ' +
      'shared with scenarios not migrated yet keeps its former body for them, with .forLegacyScenarios. If the scenario is triggered by a message ' +
      '(When.MessageReceived), it has no Result: a message returns no business ' +
      'result — describe its reaction through its effects (Then.Fact).',
    // night-review:end
  );
}

/** Said rather than returning undefined. */
export function neverPerformed(actorName: string | undefined, asked: readonly string[], played: readonly string[]): Error {
  return new Error(
    `${notPerformedBy(actorName, asked, played)}. ` +
      'The Then observes a result that does not exist — check that the When ' +
      'comes first, and that it plays this use case.',
  );
}

function notPerformedBy(actorName: string | undefined, asked: readonly string[], played: readonly string[]): string {
  if (actorName !== undefined) return `"${actorName}" did not perform ${asked.join(' nor ')} in this scenario, and performed ${played.join(', ')}`;
  return `Nobody performed ${asked.join(' or ')} in this scenario, and ${played.join(', ')} ${played.length > 1 ? 'were' : 'was'} performed`;
}

export function endedWithoutResult(actorName: string, useCase: string): Error {
  return new Error(
    `"${actorName}" performed ${useCase}, which ended without a result. A use case stopped by an error, or by a refusal ` +
      'the scenario expects, returns nothing a Then could read.',
  );
}
