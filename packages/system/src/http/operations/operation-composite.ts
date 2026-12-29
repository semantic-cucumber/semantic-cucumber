import { refuseEqualsFilter, refuseMatchesFilter, refuseUnreadFilterKeys } from '../body-filter-refusals';
import { noteOutageStub } from '../stubbed-queries';
import { httpDriverFor } from '../../drivers/mounted-drivers';
import type { ExternalApiDriver } from '../external-api.driver';
import { CompositeObservable, type CompositeDelta, type CompositeMark, type NamedPartsDelta } from '../../core/composite';
import { systemKey } from '../../core/system';
import type { Observable, ObservableForm, System } from '../../core/system';
import { declarationSeal, declareView, type DeclarationSeal } from '../../core/view-declaration';
import type { StubsResolver, CommandDeclaration, QueryDeclaration, OperationDeclaration, OutboundFamily, OperationDeclarations, SystemDeclaration } from './operation-types';
import { failsWithStub, placedAndNoted } from './stubs';
import { undeclaredCallsOf } from './recorded-calls';
import { Command, Query } from './operation';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from '../../core/built-by-library';

type BoundOperation<D extends OperationDeclaration<string>, F extends OutboundFamily> =
  D extends QueryDeclaration<infer P, infer Q, infer R> ? Query<P, Q, R> :
  D extends CommandDeclaration<infer P, infer Q, infer R> ? Command<P, Q, R> & { readonly semanticFamily: F } :
  never;

type FamilyOf<C> = C extends { readonly semanticFamily: infer F extends OutboundFamily } ? F : 'call';

export type BoundOperations<T extends OperationDeclarations, F extends OutboundFamily = 'call'> = {
  readonly [K in keyof T]: BoundOperation<T[K], F>;
};

/**
 * Binds declared operations to the system that serves them. Internal: a corpus declares a
 * system (`Systems.ExternalApi.create`, `Systems.X.with`), never a bare bag of operations,
 * which would not be observable as a whole.
 */
export function createOperations<T extends OperationDeclarations>(
  system: { readonly name: string; readonly backend?: string },
  declared: T,
): BoundOperations<T>;
export function createOperations<T extends OperationDeclarations>(
  system: { readonly name: string; readonly backend?: string },
  stubs: ExternalApiDriver,
  declared: T,
): BoundOperations<T>;
export function createOperations<T extends OperationDeclarations>(
  system: { readonly name: string; readonly backend?: string },
  stubsOrDeclared: ExternalApiDriver | T,
  maybeDeclared?: T,
): BoundOperations<T> {
  const [resolveStubs, declared]: [StubsResolver, T] =
    maybeDeclared === undefined
      ? [() => httpDriverFor(declaredBackend(system)), stubsOrDeclared as T]
      : [() => stubsOrDeclared as ExternalApiDriver, maybeDeclared];

  const bound: Record<string, Command<string> | Query<string>> = {};
  const identity = systemKey(system);

  for (const [key, declaration] of Object.entries(declared)) {
    const name = `${identity}:${key}`;
    refuseDeclaredBodyFilter(name, declaration.definition.match.body);
    if (declaration.kind === 'query') {
      bound[key] = Query.bind(name, identity, declaration, resolveStubs);
    } else {
      bound[key] = Command.bind(name, identity, declaration, resolveStubs);
    }
  }

  return bound as never;
}

// By its prototype: a family's constructor is protected, reachable only through `with`.
type CompositeClass = { readonly prototype: OperationComposite };

/** The commands of a declaration: the leaves of its composite, queries being the effect of nothing. */
type CommandsOf<T extends OperationDeclarations> = {
  readonly [K in keyof T as T[K] extends QueryDeclaration ? never : K]: BoundOperation<T[K], OutboundFamily>;
};

/** A composed system: its operations, and a delta that reads each command by name (`delta.reserveStock`). */
export type ComposedSystem<C, T extends OperationDeclarations> = Omit<C, 'since'> &
  BoundOperations<T, FamilyOf<C>> & { since(mark: CompositeMark): Promise<NamedPartsDelta<CommandsOf<T>>> };

/** The base class `X.with(declaration)` returns: extend it for behaviour, then `create()`. */
export interface DeclaredSystemClass<B extends CompositeClass, T extends OperationDeclarations> {
  new (resolve: StubsResolver, seal: DeclarationSeal): B['prototype'];
  /** Instantiates the declared system and links its operations. `new` cannot. */
  create<C extends OperationComposite>(this: new (resolve: StubsResolver, seal: DeclarationSeal) => C): ComposedSystem<C, T>;
}

/**
 * A system whose parts are its operations, observed as their composite: asserting one
 * operation covers the whole, an absence checked on the whole means every part is empty, and an
 * unasserted operation is denounced by its own name.
 *
 * Declared once with `with({ name, operations })`, which also gives the analysis the single
 * place it reads. The composite is built by `create()` from the same instances the system
 * exposes, so observing `system.reserveStock` and the whole speaks of one observable.
 */
export abstract class OperationComposite implements System, Observable<CompositeMark, CompositeDelta> {
  // Set by the class `with` builds, never by the corpus: abstract, it would be demanded of every subclass.
  declare readonly name: string;

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  // A true private field: a data property would be picked up as a second journal of the same name.
  #parts?: CompositeObservable;

  #operations: OperationDeclarations = {};

  /** What its operations are: calls to an external API, unless the family says otherwise. */
  readonly semanticFamily: OutboundFamily = 'call';

  // `family` only words the refusal: every family passes its own, `with` passes the seal.
  protected constructor(
    private readonly resolveDriver: StubsResolver,
    seal: DeclarationSeal,
    declaration: { readonly name: string } | undefined,
    family = 'ExternalApi',
  ) {
    declareView(this, seal, family, declaration);
  }

  /**
   * For behaviour a standard operation does not cover (`this.driver.recorded(…)`). Resolved on
   * use, so a `create()` at module top level never reads the registry at import.
   */
  protected get driver(): ExternalApiDriver {
    return this.resolveDriver();
  }

  /**
   * The base class of a system with behaviour of its own, instantiated by `create()`:
   * `class Mailbox extends Systems.Mailbox.with({ name, operations }) { fails() {…} }`.
   */
  static with<B extends CompositeClass, T extends OperationDeclarations>(
    this: B,
    declaration: SystemDeclaration<T>,
  ): DeclaredSystemClass<B, T> {
    const identity = systemKey(declaration);
    // Cast to a concrete signature: a mixin over an abstract one must itself be abstract.
    const Base = this as unknown as new (resolve: StubsResolver, seal: DeclarationSeal, declaration: { readonly name: string }) => OperationComposite;

    class Declared extends Base {
      readonly name = identity;

      constructor(resolve: StubsResolver, seal: DeclarationSeal) {
        super(resolve, seal, { name: identity });
      }

      static create<C extends OperationComposite>(this: new (resolve: StubsResolver, seal: DeclarationSeal) => C): ComposedSystem<C, T> {
        return OperationComposite.compose(this, declaration);
      }
    }
    return Declared as unknown as DeclaredSystemClass<B, T>;
  }

  private static compose<C extends OperationComposite, T extends OperationDeclarations>(
    SystemClass: new (resolve: StubsResolver, seal: DeclarationSeal) => C,
    declaration: SystemDeclaration<T>,
  ): ComposedSystem<C, T> {
    const resolveStubs: StubsResolver = () => httpDriverFor(declaredBackend(declaration));
    const instance = new SystemClass(resolveStubs, declarationSeal());
    backendBySystem.set(instance, declaredBackend(declaration));
    const operations = createOperations(declaration, declaration.operations);
    // Queries are observable but are the effect of nothing: as leaves, `none()` would watch
    // for a write that does not exist.
    const commands = Object.entries(operations).filter(
      (entry): entry is [string, Observable<unknown, unknown>] => isObservable(entry[1]) && !(entry[1] instanceof Query),
    );
    const leaves = [...commands.map(([, command]) => command), ...undeclaredCallsOf(instance.name, declaration.operations, resolveStubs)];
    leaves.forEach((leaf) => declaredAs(leaf, instance.semanticFamily));
    instance.#operations = declaration.operations;
    instance.#parts = new CompositeObservable(
      instance.name,
      leaves,
      Object.fromEntries(commands.map(([part, command]) => [part, command.name])),
    );
    return Object.assign(instance, operations) as ComposedSystem<C, T>;
  }

  get leaves(): readonly Observable<unknown, unknown>[] {
    return this.composite().leaves;
  }

  get form(): ObservableForm {
    return this.composite().form;
  }

  mark(): Promise<CompositeMark> {
    return this.composite().mark();
  }

  since(mark: CompositeMark): Promise<CompositeDelta> {
    return this.composite().since(mark);
  }

  deltaReadBy(delta: CompositeDelta, read: (part: unknown, leaf: Observable<unknown, unknown>) => unknown): CompositeDelta {
    return this.composite().deltaReadBy(delta, read);
  }

  /** Every declared operation answers 503, as when the whole service is down. */
  unavailable(): Promise<void> {
    return this.failEveryOperation(503);
  }

  /**
   * Each operation of the declaration answers this error, those declared after the phrase was written included. Noted
   * as outages, not as stubs the act must call: the act calls only what it needs of a system down, and the
   * run tells which of them it met (d27).
   */
  protected async failEveryOperation(status: number, body?: unknown): Promise<void> {
    await placedAndNoted(this.placeEveryFailure(status, body), () => this.noteEveryOutage());
  }

  private async placeEveryFailure(status: number, body: unknown): Promise<void> {
    for (const [key, declared] of Object.entries(this.#operations)) {
      await failsWithStub({ name: `${this.name}:${key}`, definition: declared.definition, stubs: () => this.driver }, {}, status, body);
    }
  }

  // Noted together: their marks then share a single read of the journal.
  private noteEveryOutage(): Promise<unknown> {
    const bound = this as unknown as Record<string, Observable<unknown, unknown>>;
    return Promise.all(
      Object.entries(this.#operations).map(([key, declared]) =>
        noteOutageStub({ operation: bound[key]!, system: this.name, kind: declared.kind === 'query' ? 'query' : 'command', whole: true }),
      ),
    );
  }

  /** The whole, reduced to the parts the report flags. */
  restrictedTo(names: ReadonlySet<string>): CompositeObservable {
    return this.composite().restrictedTo(names);
  }

  private composite(): CompositeObservable {
    if (this.#parts === undefined) throw notComposed(this.name);
    return this.#parts;
  }
}

/**
 * An active external collaborator: a partner the application talks to.
 *
 * `Systems.ExternalApi.create({ name, operations })` when it needs no behaviour of its own,
 * `class X extends Systems.ExternalApi.with({ name, operations }) { … }` otherwise.
 */
export abstract class ExternalApiSystem extends OperationComposite {
  override readonly semanticFamily = 'call' as const;

  protected constructor(resolveDriver: StubsResolver, seal: DeclarationSeal, declaration: { readonly name: string }) {
    super(resolveDriver, seal, declaration, 'ExternalApi');
  }

  /**
   * Declares a system in one call, when it needs no method of your own. Otherwise extend `with(…)`.
   *
   * ```ts
   * const payments = Systems.ExternalApi.create({ name: 'payments', operations });
   * ```
   */
  static create<T extends OperationDeclarations>(
    declaration: SystemDeclaration<T>,
  ): ComposedSystem<ExternalApiSystem, T> {
    return ExternalApiSystem.with(declaration).create();
  }

  /** Every operation answers this error; as on an operation, an error replaces the success placed before. */
  failsWith(status: number, body?: unknown): Promise<void> {
    return this.failEveryOperation(status, body);
  }
}

/** The family is the declaring system's: the same command is a call in an external API, a message in a mailbox. */
function declaredAs(leaf: Observable<unknown, unknown>, family: OutboundFamily): void {
  Object.defineProperty(leaf, 'semanticFamily', { value: family, enumerable: true, configurable: true });
}

function isObservable(value: unknown): value is Observable<unknown, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Partial<Observable<unknown, unknown>>).mark === 'function' &&
    typeof (value as Partial<Observable<unknown, unknown>>).since === 'function'
  );
}

function notComposed(name: string): Error {
  return new Error(
    `"${name}" was not instantiated by create(): its operations are not ` +
      'linked, so it cannot be observed as their composite. Instantiate it with `X.create()`, never `new X()`.',
  );
}


// Kept beside the system, not on it: a data property would be read as one of its journals.
const backendBySystem = new WeakMap<object, string>();

function declaredBackend(declaration: { readonly name: string; readonly backend?: string }): string {
  return declaration.backend ?? declaration.name;
}

/**
 * The backend that holds a system's URL, under which `mocks.mountPoints` names it. Read from the declaration, never
 * cut out of the system's key: a name or a backend may hold a colon, and the key would give back only what precedes it.
 */
export function backendOf(system: unknown): string | undefined {
  return typeof system === 'object' && system !== null ? backendBySystem.get(system) : undefined;
}

/** An external API or a mailbox: measured by its calls, scenario by scenario, never as a whole left unmeasured. */
export function isOperationSystem(value: unknown): boolean {
  return value instanceof OperationComposite;
}

// A body filter declared with the operation is placed as one written on the mock: it is refused alike.
function refuseDeclaredBodyFilter(name: string, body: { readonly matches?: readonly Record<string, unknown>[]; readonly equals?: Record<string, unknown> } | undefined): void {
  if (body === undefined) return;
  refuseUnreadFilterKeys(name, body);
  refuseMatchesFilter(name, ...(body.matches ?? []));
  if (body.equals !== undefined) refuseEqualsFilter(name, body.equals);
}
