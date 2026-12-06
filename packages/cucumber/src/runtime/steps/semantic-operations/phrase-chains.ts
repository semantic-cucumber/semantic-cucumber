import { Actor } from '../../actors/actor';
import { type Keyword, type KeywordOperation, type RenamedOperation } from '../../../vocabulary/steps/convention';
import { type BrowserConditions, type CompositeDelta, type Immediately, type RecordedRequest, type SemanticFamily, type Throughout, type Within } from '@semantic-cucumber/system';
import { type IncomingEvent } from '../../systems/event-transport';
import type { Named, PhraseOf } from '../named-slots';
import type { ElementHandle } from '../../front/elements/dom';
import type { SingleKind } from '../../front/elements/kinds';
import type { HandedOver, KeptValue, NoObjectRead, Observed, ObservedElement } from '../../observed-values/observed-types';
import type { AnyUseCase, HttpTriggers, ResultOfTriggers, UiTriggers, UseCase, UseCaseOfTriggers } from '../../use-cases/use-case';
import { type Legacy } from '../legacy';
import { type Ways } from '../ways';

/**
 * An operation is a contract: the concepts it announces exist as objects in the callback, received by the names and
 * types the phrase gives them. Hence no regular expressions, whose captures have neither; plain `Given` /
 * `When` / `Then` remain for migration.
 */
type AllOperations = {
  ActorIs: WithCallback<Actor | Promise<Actor>>;

  /**
   * An event the service under test consumes: the callback is given `incoming` first and delivers the event
   * (`incoming.deliver`); the scenario's `@use-case` tag names the use case it tests.
   *
   * @example
   * When.EventReceived('inventory confirms an order:', (incoming, { docString }) => incoming.deliver(orderConfirmed, docString));
   */
  EventReceived: WithBroughtFirst<IncomingEvent>;

  /**
   * What a use case returned, read by `.of`: the last time the use case was played, or of a list, the one played last,
   * by the actor the phrase names, or by anyone when it names none. The list says which use cases the check fits.
   * Each part of the result carries `should`.
   *
   * @example
   * Then.Result('the {customer} is told the stock is {outcome:string}').of(readStock, (result, { outcome }) => result.body.should.match({ outcome }));
   */
  Result: WithResultOf;

  /**
   * `ActorPerforms` returns its ways of doing: the default way named in 2nd position, each
   * `.via(label, callback)` another path to the same result, played by `semantic-cucumber run`.
   *
   * @example
   * When.ActorPerforms('{customer} orders {quantity:int} unit(s) of {sku:word}', ({ customer, quantity, sku }) => customer.performs(placeOrder, { sku, quantity }));
   */
  ActorPerforms: WithWays;

  /**
   * The actor's roles in 2nd position, read as is by the analysis; without a callback the library applies them
   * (`actor.hasRoles(roles)`).
   *
   * @example
   * Given.ActorHasRoles('the {customer} acts as a merchandiser', ['merchandiser']);
   */
  ActorHasRoles: WithRolesLabel;

  /**
   * `ActorHasAccessToScope` grants the actor of its phrase a **scope**: an order, a warehouse, a
   * country. The scope is a `{x:scope}` placeholder, or a literal label in 2nd position; one per
   * phrase. The callback gives the actor that access in the application.
   *
   * @example
   * Given.ActorHasAccessToScope('(the ){customer} has access to order {order:scope}', ({ customer, order }) => customer.hasAccessToOrder(order));
   */
  ActorHasAccessToScope: WithScope;

  /**
   * `ResourceInScope` places **resources** in a scope. Each system the resource is created in
   * comes by `.applyIn`: declared for the report, never measured. The resource is a `{x:resource}`
   * placeholder, or one facet returns the identifiers it created (a table); the scope is a
   * `{x:scope}` placeholder or a literal label in 2nd position. Needs no actor.
   *
   * @example
   * Given.ResourceInScope('a pending request {hash:resource} on order {order:scope}').applyIn(requestsDb, (db, { hash, order }) => db.pending(hash, order));
   */
  ResourceInScope: WithPreparedScope;

  ActorProperty: WithProperty;

  /**
   * Mostly documentary: an actor that can authenticate is authenticated at its first act. No callback.
   *
   * @example
   * Given.ActorSignedIn('the {customer} is signed in');
   */
  ActorSignedIn: WithActorOnly;
  /** No credentials presented any more: the library calls `signOut()`. No callback. */
  ActorSignedOut: WithActorOnly;
  /**
   * The callback damages the credentials; the literal label in 2nd position names the reason for the 401.
   *
   * @example
   * Given.ActorHasInvalidCredentials("the {member}'s session has expired", 'expired session', ({ member }) => member.expireSession());
   */
  ActorHasInvalidCredentials: WithStateLabel;

  /**
   * The conditions the browser plays the scenario under, read by the app and measured by no test: a fixed clock, no network once the page
   * is loaded, a screen size, permissions granted. Given back by the library before the next scenario.
   *
   * @example
   * Given.BrowserIs('the browser is offline', { online: false });
   * Given.BrowserIs('it is {time:string}', ({ time }) => ({ clock: `2026-11-04T${time}` }));
   */
  BrowserIs: WithBrowserConditions;

  /**
   * The status code of the last use case played, by the actor the phrase names or by anyone when it names none. The
   * library writes the assertion and records the outcome for the report. The whole result is read by `Then.Result`.
   *
   * @example
   * Then.HttpStatus('the {customer} receives {status:int}');
   */
  HttpStatus: WithHttpStatus;

  State: WithFacets;

  /**
   * `Fact` checks what the phrase says in each system that proves it: the head carries the phrase, each
   * check is chained with the verb of what it reads — what changed during the `When`, nothing changed, what holds
   * now, an outbound call.
   *
   * @example
   * Then.Fact('the order {orderId:string} is refunded')
   *   .requested(payments.refundPayment, (calls, { orderId }) => calls.should.contain({ body: { orderId } }))
   *   .updatedIn(ordersDb.tables.orders, (updated, { orderId }) => updated.should.contain({ after: { id: orderId } }));
   */
  Fact: WithFactHead;
};

export type WithOperations<T> = T & AllOperations;

// The description of an operation written under another name stands where the author meets it: a key renamed in a
// mapped type loses the comment of the member it comes from.
type WrittenGivenOperations = {
  /**
   * Creates the scenario's actor: the callback returns the actor it creates, or the step fails.
   *
   * @example
   * Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => createActor(actorName, actorType));
   */
  Actor: AllOperations['ActorIs'];

  /**
   * Sets a fact carried by the phrase's actor ("registration not finished"): the library calls its `establish`.
   *
   * @example
   * Given.ActorHasProperty('the {customer} email is unconfirmed', unprovisionedAccount);
   */
  ActorHasProperty: AllOperations['ActorProperty'];

  /**
   * Sets a fact, alone in its head: each system it lives in is declared by `.applyIn`.
   *
   * @example
   * Given.Fact('the warehouse holds {units:int} unit(s) of {sku:word}').applyIn(stockDb, (db, { units, sku }) => db.seed(sku, units));
   */
  Fact: AllOperations['State'];
};

/** A keyword's registration function, offering only the operations idiomatic under it. */
export type WithKeywordOperations<T, K extends Keyword> = T &
  Pick<AllOperations, Exclude<KeywordOperation<K>, RenamedOperation>> &
  (K extends 'Given' ? WrittenGivenOperations : unknown);

/** The callback of a phrase: its object, typed from the phrase. */
type NamedCallback<Phrase, Result = unknown> = (named: Named<Phrase>) => Result;

export interface StepOptions {
  readonly timeout?: number;
  readonly wrapperOptions?: unknown;
}

/**
 * The arguments after the phrase, Cucumber's step options optionally first. One rule for every
 * phrase: the phrase, what qualifies it, what it acts on followed by its time budget, then the expectation.
 */
type Optioned<Rest extends unknown[]> = Rest | [options: StepOptions, ...Rest];

interface WithCallback<Result = unknown> {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[code: NamedCallback<Phrase, Result>]>): Legacy;
}

/** What the library brings first, then the object: `(broker, { payload })`. */
interface WithBroughtFirst<Brought> {
  <Phrase extends string | object>(
    pattern: PhraseOf<Phrase>,
    ...rest: Optioned<[code: (brought: Brought, named: Named<Phrase>) => unknown]>
  ): Legacy;
}

interface WithWays {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[code: NamedCallback<Phrase>]>): Ways<NamedCallback<Phrase>>;
  <Phrase extends string | object>(
    pattern: PhraseOf<Phrase>,
    ...rest: Optioned<[defaultWay: string, code: NamedCallback<Phrase>]>
  ): Ways<NamedCallback<Phrase>>;
}

interface WithStateLabel {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[state: string, code: NamedCallback<Phrase>]>): Legacy;
}

interface WithBrowserConditions {
  <Phrase extends string | object>(
    pattern: PhraseOf<Phrase>,
    ...rest: Optioned<[conditions: BrowserConditions | NamedCallback<Phrase, BrowserConditions>]>
  ): Legacy;
}

interface WithActorOnly {
  (pattern: string): Legacy;
}

interface WithHttpStatus {
  (pattern: string, ...rest: Optioned<[]>): Legacy;
}

interface WithResultOf {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[]>): ResultChain<Phrase>;
}

/** What any use case of a list returns, the callback of `.of` reading the result of the one played last. */
type ResultOfAny<Cases extends readonly AnyUseCase[]> = Cases[number] extends infer One
  ? One extends UseCaseOfTriggers<infer Triggers extends HttpTriggers | UiTriggers>
    ? ResultOfTriggers<Triggers>
    : One extends UseCase<never, infer Result>
      ? Result
      : never
  : never;

export interface ResultChain<Phrase> extends Legacy {
  of<Triggers extends HttpTriggers | UiTriggers>(
    useCase: UseCaseOfTriggers<Triggers>,
    verify: (result: HandedOver<ResultOfTriggers<Triggers>>, named: Named<Phrase>) => unknown,
  ): Legacy;
  of<Input, Result>(useCase: UseCase<Input, Result>, verify: (result: HandedOver<Result>, named: Named<Phrase>) => unknown): Legacy;
  of<const Cases extends readonly AnyUseCase[]>(useCases: Cases, verify: (result: HandedOver<ResultOfAny<Cases>>, named: Named<Phrase>) => unknown): Legacy;
}

interface WithRolesLabel {
  (pattern: string, roles: readonly string[]): Legacy;
  <Phrase extends string | object>(
    pattern: PhraseOf<Phrase>,
    ...rest: Optioned<[roles: readonly string[], code: NamedCallback<Phrase>]>
  ): Legacy;
}

// The scope: a `{x:scope}` placeholder, or a literal label in 2nd position.
interface WithScope {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[code: NamedCallback<Phrase>]>): Legacy;
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[scope: string, code: NamedCallback<Phrase>]>): Legacy;
}

/** `(system, { …placeholders })`: the system the phrase is set or checked in, then exactly what the Gherkin says. */
type SystemCallback<System, Phrase> = (system: System, named: Named<Phrase>) => unknown;

interface WithPreparedScope {
  /** The fact alone, each system it lives in declared by `.applyIn`. At most one facet returns the identifiers. */
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[]>): FactChain<Phrase>;
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[scope: string]>): FactChain<Phrase>;
}

/** A setup fact's facets: what the fact is in each system, applied in the order written. */
export interface FactChain<Phrase> extends Legacy {
  applyIn<System extends { name: string }>(system: System, code: SystemCallback<System, Phrase>): FactChain<Phrase>;
}

interface WithFacets {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[]>): FactChain<Phrase>;
}

interface ActorPropertyLike {
  readonly name: string;
  establish(actor: never): unknown;
}

interface WithProperty {
  (pattern: string, property: ActorPropertyLike): Legacy;
}

interface ObservedSystem<Delta = unknown> {
  mark(): Promise<unknown> | unknown;
  since(mark: never): Promise<Delta> | Delta;
  name: string;
}

/**
 * What a check's callback may return: anything but a function. A callback that returns a check instead of calling it,
 * `(button) => button.should.beDisabled`, would check nothing; a function has `call`, which this refuses. `toString`,
 * which every object has, keeps the type from being a weak one, which an array or a promise would not match.
 */
type CheckReturn = string | number | boolean | bigint | symbol | null | undefined | void | { readonly call?: never; toString(): string };

/** `(kept, { …placeholders })`: what the browser keeps under one name, which bears `should`, then exactly what the Gherkin says. */
type KeptCallback<Value, Phrase> = (kept: KeptValue<Value>, named: Named<Phrase>) => CheckReturn;

/** A system the library does not read itself: neither what a page shows nor what the browser keeps. */
type ReadByItsCheck = { readonly name: string; readonly readsPresent?: never; readonly keptByTheBrowser?: never };

/** `(system, { …placeholders })`: what the step reads of the system, at once or once a promise is kept. */
type SystemReading<System, Read, Phrase> = (system: System, named: Named<Phrase>) => Read;

/** `(read, { …placeholders })`: what the reading returned, handed as a result is. */
type ReadCallback<Read, Phrase> = (read: HandedOver<Awaited<Read>>, named: Named<Phrase>) => CheckReturn;

/** `(observed, { …placeholders })`: what the verb read, each part of which carries `should`, then exactly what the Gherkin says. */
type ObservedCallback<Delta, Phrase> = (observed: Observed<Delta>, named: Named<Phrase>) => CheckReturn;

/**
 * The delta a check's callback receives: a command or a mail gives its calls, `{ path, query, body, request }`, a
 * whole system the calls of each of its commands, any other target its delta as measured.
 */
type CheckedDelta<Target> = Target extends CallReader<infer Call> ? Call[] : Target extends ObservedSystem<infer Delta> ? PartsAsCalls<Target, Delta> : never;

type CallReader<Call> = { callOf(request: RecordedRequest): Call };

type PartsAsCalls<Target, Delta> = Delta extends CompositeDelta
  ? { readonly [Part in keyof Delta]: Part extends keyof Target ? (Target[Part] extends CallReader<infer Call> ? Call[] : Delta[Part]) : Delta[Part] }
  : Delta;

/** An observable measured from the mark of the act: never one that reads what is there now. */
type Measured<Delta> = ObservedSystem<Delta> & { readonly readsPresent?: never; readonly semanticFamily?: 'stored' };

/** An observable that reads what is there now, its mark freezing nothing: a page element, the route. */
type ReadNow<Delta> = ObservedSystem<Delta> & { readonly readsPresent: true };

/** What the browser keeps under one name, a key or a store: read as it stands, or compared with its mark as a whole. */
type Kept<Value> = { readonly name: string; readonly keptByTheBrowser: true; read(): Promise<Value> };

/** A target whose family the type knows: a check of another family does not compile. */
type Of<Family extends SemanticFamily, Delta> = ObservedSystem<Delta> & { readonly semanticFamily: Family };

/** A table, a collection or a key pattern: the place, whose facet of this kind of change the verb reads. */
type Place<Genre extends string, Delta> = { readonly name: string; readonly semanticFamily: 'stored' } & {
  readonly [Facet in Genre]: ObservedSystem<Delta>;
};

/** An absence says when to read it, and may keep only part of what changed. */
type ObservedFilter<Delta, Phrase> = (observed: Observed<Delta>, named: Named<Phrase>) => unknown;

interface WithFactHead {
  <Phrase extends string | object>(pattern: PhraseOf<Phrase>, ...rest: Optioned<[]>): FactCheckChain<Phrase>;
}

/** A fact's checks, one per system that proves it, played in the order written. */
export interface FactCheckChain<Phrase> extends Legacy {
  /** What changed during the `When`: the delta first, then the named object. Without a callback, the DataTable of the step. */
  changedIn<Delta>(observable: Measured<Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  changedIn<Delta>(observable: Measured<Delta>, budget: Within, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  changedIn(observable: Measured<unknown>, budget?: Within): FactCheckChain<Phrase>;
  /** What the browser keeps under a key or in a store, where the `When` changed it: what it keeps now first, then the named object. */
  changedIn<Value>(kept: Kept<Value>, code: KeptCallback<Value, Phrase>): FactCheckChain<Phrase>;
  changedIn<Value>(kept: Kept<Value>, budget: Within, code: KeptCallback<Value, Phrase>): FactCheckChain<Phrase>;
  changedIn(kept: Kept<unknown>, budget?: Within): FactCheckChain<Phrase>;

  /** What the browser holds now (`Browser.route`, its storage, its cookies): read again until it passes under `within`. */
  holdsIn<Delta>(shown: ReadNow<Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  holdsIn<Delta>(shown: ReadNow<Delta>, budget: Within | Throughout, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  /** What the browser keeps now under a key or in a store, whoever wrote it: a state, never the proof of a write. */
  holdsIn<Value>(kept: Kept<Value>, code: KeptCallback<Value, Phrase>): FactCheckChain<Phrase>;
  holdsIn<Value>(kept: Kept<Value>, budget: Within | Throughout, code: KeptCallback<Value, Phrase>): FactCheckChain<Phrase>;
  /** What holds in a system: the first function reads it, and the second verifies what was read, each part of which carries `should`. */
  holdsIn<System extends ReadByItsCheck, Read>(system: System, read: SystemReading<System, Read, Phrase>, code: ReadCallback<Read, Phrase>): FactCheckChain<Phrase>;
  holdsIn<System extends ReadByItsCheck, Read>(
    system: System,
    budget: Within | Throughout,
    read: SystemReading<System, Read, Phrase>,
    code: ReadCallback<Read, Phrase>,
  ): FactCheckChain<Phrase>;

  /** Rows created in a table, a collection or a key pattern during the `When`. */
  createdIn<Delta>(table: Place<'created', Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  createdIn<Delta>(table: Place<'created', Delta>, budget: Within, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  createdIn(table: Place<'created', unknown>, budget?: Within): FactCheckChain<Phrase>;

  /** Rows updated, `{ before, after }`: only a table with a key can tell an update from a removal and a creation. */
  updatedIn<Delta>(table: Place<'updated', Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  updatedIn<Delta>(table: Place<'updated', Delta>, budget: Within, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  updatedIn(table: Place<'updated', unknown>, budget?: Within): FactCheckChain<Phrase>;

  removedFrom<Delta>(table: Place<'removed', Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  removedFrom<Delta>(table: Place<'removed', Delta>, budget: Within, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  removedFrom(table: Place<'removed', unknown>, budget?: Within): FactCheckChain<Phrase>;

  /** A call an external API received: the callback gets its calls, `{ path, query, body, request }`. Bare, at least one. */
  requested<Target extends Of<'call', unknown>>(call: Target, code: ObservedCallback<CheckedDelta<Target>, Phrase>): FactCheckChain<Phrase>;
  requested<Target extends Of<'call', unknown>>(call: Target, budget: Within, code: ObservedCallback<CheckedDelta<Target>, Phrase>): FactCheckChain<Phrase>;
  requested(call: Of<'call', unknown>, budget?: Within): FactCheckChain<Phrase>;

  /** A message the application sent: a mail gives its calls, as `.requested`; an event on a topic or a push, its messages. */
  sent<Target extends Of<'message', unknown>>(message: Target, code: ObservedCallback<CheckedDelta<Target>, Phrase>): FactCheckChain<Phrase>;
  sent<Target extends Of<'message', unknown>>(message: Target, budget: Within, code: ObservedCallback<CheckedDelta<Target>, Phrase>): FactCheckChain<Phrase>;
  sent(message: Of<'message', unknown>, budget?: Within): FactCheckChain<Phrase>;

  /**
   * What the page shows at the check, a state: bare, the element is visible; a callback reads what it shows; under
   * `within` read again until true, under `throughout` held; a toaster by what it shows now.
   */
  shown<Element extends OnScreen<unknown>>(element: Element, code: ShownCallback<Element, Phrase>): FactCheckChain<Phrase>;
  shown<Element extends OnScreen<unknown>>(element: Element, budget: Within | Throughout, code: ShownCallback<Element, Phrase>): FactCheckChain<Phrase>;
  shown(element: OnScreen<unknown>, budget?: Within | Throughout): FactCheckChain<Phrase>;

  /**
   * Something new on screen during the `When`: an entry a journal noted, or an occurrence an element shows that it did
   * not show when the `When` began. The callback gets the new occurrences only.
   */
  appears<Delta>(element: OnScreen<Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  appears<Delta>(element: OnScreen<Delta>, budget: Within, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  appears(element: OnScreen<unknown>, budget?: Within): FactCheckChain<Phrase>;

  /**
   * Something shown when the `When` began is gone at the check: a dialog confirmed, a line removed, a toast dismissed.
   * The callback gets the occurrences gone; an element not shown at the start fails, nothing of it could disappear.
   */
  disappears<Delta>(element: OnScreen<Delta>, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  disappears<Delta>(element: OnScreen<Delta>, budget: Within, code: ObservedCallback<Delta, Phrase>): FactCheckChain<Phrase>;
  disappears(element: OnScreen<unknown>, budget?: Within): FactCheckChain<Phrase>;

  /** The absence of what the verb after it says: when to read is always written, a callback filters what counts. */
  readonly not: NegatedChecks<Phrase>;
}

type OnScreen<Delta> = Of<'shown', Delta> | ReadNow<Delta>;

/**
 * What the callback of a `.shown` reads: the one element on screen of a button, a link, a field, a box or a group of
 * radios, with the checks of its kind, and every element any other target shows. An element whose reading is no
 * object, a text or a number, is read as a list too: such a value has no checks of its own.
 */
type ShownCallback<Element, Phrase> =
  Element extends ElementHandle<infer Nature extends SingleKind>
    ? Element extends ObservedSystem<readonly (infer Read)[]>
      ? [Read] extends [NoObjectRead]
        ? ObservedCallback<readonly Read[], Phrase>
        : (element: ObservedElement<Read, Nature>, named: Named<Phrase>) => CheckReturn
      : never
    : Element extends ObservedSystem<infer Delta>
      ? ObservedCallback<Delta, Phrase>
      : never;

/** Each verb under `.not`, with the parameters of an absence. */
export interface NegatedChecks<Phrase> {
  changedIn<Delta>(observable: Measured<Delta>, budget: Immediately | Throughout, filter?: ObservedFilter<Delta, Phrase>): FactCheckChain<Phrase>;
  /** A key or a store keeps one value: left as it was or not, with no part of a change to set aside. */
  changedIn(kept: Kept<unknown>, budget: Immediately | Throughout): FactCheckChain<Phrase>;
  createdIn<Delta>(table: Place<'created', Delta>, budget: Immediately | Throughout, filter?: ObservedFilter<Delta, Phrase>): FactCheckChain<Phrase>;
  updatedIn<Delta>(table: Place<'updated', Delta>, budget: Immediately | Throughout, filter?: ObservedFilter<Delta, Phrase>): FactCheckChain<Phrase>;
  removedFrom<Delta>(table: Place<'removed', Delta>, budget: Immediately | Throughout, filter?: ObservedFilter<Delta, Phrase>): FactCheckChain<Phrase>;
  requested<Target extends Of<'call', unknown>>(call: Target, budget: Immediately | Throughout, filter?: ObservedFilter<CheckedDelta<Target>, Phrase>): FactCheckChain<Phrase>;
  sent<Target extends Of<'message', unknown>>(message: Target, budget: Immediately | Throughout, filter?: ObservedFilter<CheckedDelta<Target>, Phrase>): FactCheckChain<Phrase>;
  appears<Delta>(element: OnScreen<Delta>, budget: Immediately | Throughout, filter?: ObservedFilter<Delta, Phrase>): FactCheckChain<Phrase>;
  /** Not visible at the check: a state, read once, or again until true under `within`; nothing to check, no callback. */
  shown(element: OnScreen<unknown>, budget?: Within | Throughout): FactCheckChain<Phrase>;
  /** Still there: the one check under `.not` that first needs something, an occurrence shown when the `When` began. */
  disappears<Delta>(element: OnScreen<Delta>, budget: Immediately | Throughout, filter?: ObservedFilter<Delta, Phrase>): FactCheckChain<Phrase>;
}

/** The operations whose phrase declares a fact set in a system: never measured, mentioned. */
export type FactOperation = 'State' | 'ResourceInScope';
