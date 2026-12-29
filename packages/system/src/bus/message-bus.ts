import type { System } from '../core/system';
import type { JournalObservable } from '../core/journal';
import { TopicMessage } from './topic-message';
import type { MessageBusDriver } from './message-bus.driver';
import { TopicObservable } from './message-bus.driver';
import { busDriver, DEFAULT_INSTANCE } from '../drivers/driver-registry';
import { creatableOnlyByDeclaration, declareView, type DeclarationSeal, type DeclaredView } from '../core/view-declaration';
import type { ViewSettings } from '../core/declared-views';
import { WATCH_VIEW } from '../core/view-lifecycle';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/**
 * A system of the **bus** family: a message bus.
 *
 * A bus is not itself observable: it exposes one journal per topic, often composed
 * (`derived(together(topicA, topicB))`). Publishing an event is an **emission**, a write at a third
 * party like a mail.
 *
 * Declared in one object, like a database: `class X extends Systems.MessageBus.with({ name,
 * topics })`, or `Systems.MessageBus.create(…)` without behaviour. The view names its bus
 * (`bus: 'audit'`), never its engine: the infra's URL says Kafka or RabbitMQ.
 */
export abstract class MessageBusSystem implements System {
  declare readonly name: string;
  declare readonly bus: string;
  /** @internal The business names of the declared topics, which the library subscribes to. */
  declare readonly watchedTopics: readonly string[];

  readonly family = 'bus';

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: MessageBusDeclaration<TopicDeclarations>) {
    declareView(this, seal, 'MessageBus', declaration);
  }

  /** The driver of the view's bus, resolved on use — to publish from a view's own helpers. */
  protected get driver(): MessageBusDriver {
    return busDriver(this.bus, this.name);
  }

  /**
   * @internal
   * Declares the view's topics to its bus. The library calls it before the first scenario, then
   * opens one subscription for every view (`openBuses`). Without topics the driver is not even read.
   */
  async [WATCH_VIEW](): Promise<void> {
    if (this.watchedTopics.length > 0) this.driver.watch(this.watchedTopics);
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Events extends Systems.MessageBus.with({ name: 'events', topics }) {}
   * const events = Events.create();
   * ```
   */
  static with<T extends TopicDeclarations>(declaration: MessageBusDeclaration<T>): DeclaredView<MessageBusSystem, { readonly topics: TopicGroup<T> }> {
    class Declared extends MessageBusSystem {
      override readonly name = declaration.name;
      override readonly bus = declaration.bus ?? DEFAULT_INSTANCE;
      override readonly watchedTopics = Object.values(declaration.topics).map((declared) => declared.topic);
      readonly topics = declareTopics(() => this.driver, declaration.topics);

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
   * const events = Systems.MessageBus.create({ name: 'events', topics });
   * ```
   */
  static create<T extends TopicDeclarations>(declaration: MessageBusDeclaration<T>): MessageBusSystem & { readonly topics: TopicGroup<T> } {
    return MessageBusSystem.with(declaration).create();
  }
}

/** What a bus view declares, in one object: its name, its bus instance, its topics. */
export interface MessageBusDeclaration<T extends TopicDeclarations> extends Pick<ViewSettings, 'resetEachScenario'> {
  readonly name: string;
  /** The bus instance of the infra; omitted, the default one. Never an engine. */
  readonly bus?: string;
  readonly topics: T;
}

export { TopicMessage };

/** A topic a bus view declares to observe, and what a message of it decodes to. */
export interface TopicDeclaration<E = unknown> {
  /** The business name: a Kafka topic or an AMQP routing key once the infra's prefix is applied. */
  readonly topic: string;
  readonly decode: (message: TopicMessage) => E;
}

/**
 * Declares an observed topic, and how its messages decode.
 *
 * ```ts
 * inventory: topic<StockEvent>('inventory'),
 * orders: topic('orders', (message) => orderSchema.fromBuffer(Buffer.from(message.value.subarray(5)))),
 * ```
 *
 * Without `decode`, the body is read as JSON, typed by the topic's parameter; a body that is not
 * JSON fails the step that reads it. `decode` is for the rest: another format (from the bytes,
 * `message.value`), the key or the headers joined to the body, an envelope to take off. On AMQP,
 * the name may be a routing-key pattern (`order.*`, `order.#`).
 */
export function topic<E = unknown>(name: string): TopicDeclaration<NoInfer<E>>;
export function topic<E>(name: string, decode: (message: TopicMessage) => E): TopicDeclaration<E>;
export function topic<E>(name: string, decode?: (message: TopicMessage) => E): TopicDeclaration<E> {
  return { topic: name, decode: decode ?? ((message) => message.json<E>()) };
}

/** The topics a bus view declares, by the name its sentences use. */
export type TopicDeclarations = Record<string, TopicDeclaration<any>>;

type EventOf<D> = D extends TopicDeclaration<infer E> ? E : unknown;

export type TopicGroup<T extends TopicDeclarations> = {
  readonly [K in keyof T]: JournalObservable<EventOf<T[K]>> & { readonly semanticFamily: 'message' };
};

/**
 * The journals of the declared topics. Each is named `bus:<topic>` — the business name, never the
 * engine, so that a report reads the same on Kafka and on RabbitMQ — and resolves its driver on its
 * first `mark`, never at import.
 */
function declareTopics<T extends TopicDeclarations>(driver: () => MessageBusDriver, declared: T): TopicGroup<T> {
  const group: Record<string, unknown> = {};
  for (const [name, declaration] of Object.entries(declared)) {
    group[name] = new TopicObservable(`bus:${declaration.topic}`, () => driver().collected(declaration.topic), declaration.decode);
  }
  return group as TopicGroup<T>;
}
