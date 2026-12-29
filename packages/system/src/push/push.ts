import type { System } from '../core/system';
import type { JournalObservable } from '../core/journal';
import { pushDriver } from '../drivers/driver-registry';
import { SubjectObservable, type PushDriver } from './push.driver';
import { creatableOnlyByDeclaration, declareView, type DeclarationSeal, type DeclaredView } from '../core/view-declaration';
import type { ViewSettings } from '../core/declared-views';
import { END_VIEW_SCENARIO, VIEW_REFUSAL, WATCH_VIEW } from '../core/view-lifecycle';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/**
 * Like `MessageBusSystem`, not an observable itself: it exposes one per declared message. A pushed message is an output
 * aimed at a client, distinct from a bus's anonymous emission.
 *
 * Declared in one object, like a bus: `class X extends Systems.PushChannel.with({ name,
 * messages })`, or `Systems.PushChannel.create(…)` without behaviour. Named after the role, not a
 * transport: the infra says which one with `withPush`.
 */
export abstract class PushChannelSystem implements System {
  // Set by the class `with` builds, never by the corpus.
  declare readonly name: string;

  readonly family = 'push';

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: PushChannelDeclaration<MessageDeclarations>) {
    declareView(this, seal, 'PushChannel', declaration);
  }

  /**
   * @internal
   * Called by the library before each scenario's first step and its measure: after the suite's hooks, which may set up
   * what the server needs to accept the client. Idempotent: push systems share the scenario's connection.
   */
  async [WATCH_VIEW](): Promise<void> {
    await pushDriver().watch();
  }

  /** @internal Why the scenario's connection was refused, undefined when it opened: the library says it at the end of the run. */
  [VIEW_REFUSAL](): string | undefined {
    return pushDriver().refusal();
  }

  /** @internal Called by the library once the scenario's measures are read: the next scenario opens its own connection. */
  async [END_VIEW_SCENARIO](): Promise<void> {
    await pushDriver().endScenario();
  }

  /** The connection, for a method of the view that sends to the server: a room to join, a request to make. */
  protected get driver(): PushDriver {
    return pushDriver();
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Live extends Systems.PushChannel.with({ name: 'live', messages }) {}
   * const live = Live.create();
   * ```
   */
  static with<T extends MessageDeclarations>(declaration: PushChannelDeclaration<T>): DeclaredView<PushChannelSystem, { readonly messages: MessageGroup<T> }> {
    class Declared extends PushChannelSystem {
      override readonly name = declaration.name;
      readonly messages = declareMessages(this.name, declaration.messages);

      constructor(seal: DeclarationSeal) {
        super(seal, declaration);
      }
    }
    return creatableOnlyByDeclaration(Declared);
  }

  /**
   * Declares a system in one call, when it needs no method of your own. Otherwise extend `with(…)`.
   *
   * ```ts
   * const live = Systems.PushChannel.create({ name: 'live', messages });
   * ```
   */
  static create<T extends MessageDeclarations>(declaration: PushChannelDeclaration<T>): PushChannelSystem & { readonly messages: MessageGroup<T> } {
    return PushChannelSystem.with(declaration).create();
  }
}

/** What a push view declares, in one object: its name and the messages it observes. */
export interface PushChannelDeclaration<T extends MessageDeclarations> extends Pick<ViewSettings, 'resetEachScenario'> {
  readonly name: string;
  readonly messages: T;
}

/** A kind of message a push view observes: the subject it is pushed under, and what its body gives. */
export interface MessageDeclaration<E = unknown> {
  /** The name the client gave the message: a socket.io event, a frame's own name field. */
  readonly subject: string;
  readonly decode: (body: unknown) => E;
}

/**
 * Declares a kind of pushed message by its subject. A phrase then receives each message's body,
 * typed as declared — the type is the project's word for what its own client sets beside the subject:
 *
 * ```ts
 * orderShipped: pushMessage<ShippedNews>('orderShipped'),
 * ```
 *
 * `decode` takes the body apart when it is an envelope of the project's own.
 */
export function pushMessage<P = unknown>(subject: string): MessageDeclaration<P>;
export function pushMessage<E>(subject: string, decode: (body: unknown) => E): MessageDeclaration<E>;
export function pushMessage<E>(subject: string, decode?: (body: unknown) => E): MessageDeclaration<E | unknown> {
  return { subject, decode: decode ?? ((body) => body) };
}

/** The messages a push view declares, by the name its sentences use. */
export type MessageDeclarations = Record<string, MessageDeclaration<any>>;

type PushedOf<D> = D extends MessageDeclaration<infer E> ? E : unknown;

export type MessageGroup<T extends MessageDeclarations> = {
  readonly [K in keyof T]: JournalObservable<PushedOf<T[K]>> & { readonly semanticFamily: 'message' };
};

/**
 * The journals of the declared messages, named `<system>:<subject>` as the notices and the report
 * show them. Each resolves the driver on its first `mark`, never at import.
 */
function declareMessages<T extends MessageDeclarations>(system: string, declared: T): MessageGroup<T> {
  const group: Record<string, unknown> = {};
  for (const [name, declaration] of Object.entries(declared)) {
    group[name] = new SubjectObservable(
      `${system}:${declaration.subject}`,
      () => pushDriver().collected().filter((pushed) => pushed.subject === declaration.subject),
      (pushed) => declaration.decode(pushed.body),
    );
  }
  return group as MessageGroup<T>;
}
