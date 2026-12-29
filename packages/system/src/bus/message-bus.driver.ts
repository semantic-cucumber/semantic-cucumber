import { BUS_ASSIGNMENT_BOUND_MS, type BusMessage, type BusTap, type BusClient } from './clients/message-bus-client';
import { JournalObservable, rewoundJournal, type JournalMark } from '../core/journal';
import { TopicMessage } from './topic-message';
import { announceSentToService } from '../core/sent-to-service';

export interface MessageBusDriverOptions {
  /**
   * The prefix of the environment's topics — `staging.shop`.
   *
   * It belongs to the deployment, not to the corpus: a business view names `shipping`, and
   * this is where it becomes a real topic (Kafka) or routing key (AMQP). Writing the prefix in the
   * steps would make their meaning depend on an environment variable.
   */
  readonly topicPrefix?: string;
}

/**
 * The access to a message bus, and what makes observable slices of it — whatever the engine.
 *
 * A bus is a **journal**: messages are appended. The delta is therefore exact and free — the
 * messages seen between the mark and now — where a database needs to compare states.
 *
 * Collection is passive: the views declare their topics (`watch`), the library opens a single
 * subscription before the first scenario (`open`), and messages pile up for every view to read
 * its share. One subscription per view would make the views of a corpus fight over it: an engine
 * client subscribes once.
 */
export class MessageBusDriver {
  private readonly received: BusMessage[] = [];
  private readonly watched = new Set<string>();
  private readonly published = new Set<string>();
  private readonly prefix: string;
  private subscribed = false;

  /** @internal */
  static of(client: BusClient, options: MessageBusDriverOptions = {}): MessageBusDriver {
    return new MessageBusDriver(client, options);
  }

  private constructor(
    private readonly client: BusClient,
    options: MessageBusDriverOptions = {},
  ) {
    this.prefix = options.topicPrefix ?? '';
  }

  /** A reader of every topic of the bus, from a consumer of its own; none where the engine has none. */
  tap(): BusTap | undefined {
    return this.client.tap?.();
  }

  /** The real topic of a topic named in business terms. */
  topicName(topic: string): string {
    return this.prefix === '' ? topic : `${this.prefix}.${topic}`;
  }

  /**
   * Declares topics to collect; the subscription opens with `open`. Once it is open, a topic not
   * already watched is refused: messages published before it would be missing from its journal.
   * @internal
   */
  watch(topics: readonly string[]): void {
    const unwatched = topics.filter((topic) => !this.watched.has(topic));
    if (unwatched.length === 0) return;
    if (this.subscribed) {
      throw new Error(
        `The bus is already subscribed; topic ${unwatched.join(', ')} comes too late. ` +
          'Declare it in the topics of a Systems.MessageBus view built when the suite\'s modules load.',
      );
    }
    for (const topic of unwatched) this.watched.add(topic);
  }

  /**
   * Subscribes to every declared topic, once — before the first scenario: a subscription taken
   * after the act would not have seen what the act produced. Without topics, nothing is opened.
   * @internal
   */
  async open(): Promise<void> {
    if (this.subscribed || this.watched.size === 0) return;
    this.subscribed = true;
    try {
      await this.client.subscribe(
        [...this.watched].map((topic) => this.topicName(topic)),
        (message) => {
          this.received.push(message);
        },
      );
    } catch (error) {
      this.subscribed = false;
      throw error;
    }
  }

  /** Publishes bytes as they are, text as UTF-8, anything else as JSON. */
  publish(
    topic: string,
    body: unknown,
    key: string | Uint8Array | null = null,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    this.published.add(topic);
    announceSentToService({ kind: 'bus', topic, payload: body });
    return this.client.publish({
      topic: this.topicName(topic),
      key: typeof key === 'string' ? UTF8.encode(key) : key,
      headers,
      ...encoded(body),
    });
  }

  /**
   * Empties the collector. Between campaigns, not between scenarios: an act is scoped by its mark,
   * and emptying during an observation fails the delta rather than falsifying it.
   * @internal
   */
  reset(): void {
    this.received.length = 0;
  }

  /** @internal Forgets the topics the suite published to: a scenario waits only for its own messages. */
  forgetPublished(): void {
    this.published.clear();
  }

  /**
   * Waits, at most `boundMs`, for the messages still on their way: the last reading of a
   * scenario would otherwise miss a message the service published before answering, or the write it
   * makes once it has consumed the suite's event. A bus that cannot tell gets the whole bound: taken for
   * drained, it credited the next scenario with a message of this one. A topic
   * being taken in by the subscription adds `BUS_ASSIGNMENT_BOUND_MS` to the wait for its messages.
   * @internal
   */
  async settle(boundMs: number, clock: SettleClock = REAL_CLOCK): Promise<Settling> {
    if (!this.subscribed && this.published.size === 0) return 'settled';
    const published = [...this.published].map((topic) => this.topicName(topic));
    const startedAt = clock.now();
    let sawAssigning = false;
    for (;;) {
      const backlog = await this.client.backlog(published);
      sawAssigning ||= backlog === 'assigning';
      if (backlog === 'drained') return 'settled';
      if (backlog === 'unknown') {
        await clock.wait(Math.max(0, startedAt + boundMs - clock.now()));
        return 'unverified';
      }
      if (backlog === 'consuming') {
        if (clock.now() >= startedAt + boundMs) return 'settled';
      } else if (clock.now() >= startedAt + boundMs + (sawAssigning ? BUS_ASSIGNMENT_BOUND_MS : 0)) {
        // A topic just taken in is read from its start: its messages arrive once assigned, past the usual bound.
        return 'late';
      }
      await clock.wait(BACKLOG_POLL_MS);
    }
  }

  /** The messages collected on a topic named in business terms, in arrival order. */
  collected(topic: string): readonly BusMessage[] {
    const real = this.topicName(topic);
    return this.received.filter((message) => topicMatches(real, message.topic));
  }

  /** @internal */
  close(): Promise<void> {
    return this.client.close();
  }
}

const UTF8 = new TextEncoder();

// A string was always sent as JSON text: the corpora publish JSON already serialized.
function encoded(payload: unknown): { value: Uint8Array; contentType?: string } {
  if (payload instanceof Uint8Array) return { value: payload };
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return { value: UTF8.encode(text), contentType: 'application/json' };
}

/**
 * `late`: messages were still on their way when the bound ran out. `unverified`: the bound was waited for a bus that
 * could not tell whether any was.
 */
export type Settling = 'settled' | 'late' | 'unverified';

export interface SettleClock {
  now(): number;
  wait(ms: number): Promise<void>;
}

const REAL_CLOCK: SettleClock = {
  now: () => Date.now(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const BACKLOG_POLL_MS = 25;

/**
 * Whether a message travelling on `address` belongs to the topic `pattern`. Equality, except for
 * AMQP routing-key patterns: `*` stands for one word, `#` for zero or more. A Kafka topic name
 * cannot hold either character, so one rule serves both engines.
 */
export function topicMatches(pattern: string, address: string): boolean {
  if (!pattern.includes('*') && !pattern.includes('#')) return pattern === address;
  return wordsMatch(pattern.split('.'), address.split('.'));
}

function wordsMatch(pattern: readonly string[], words: readonly string[]): boolean {
  if (pattern.length === 0) return words.length === 0;
  const [head, ...rest] = pattern;
  if (head === '#') return words.some((_, skipped) => wordsMatch(rest, words.slice(skipped))) || wordsMatch(rest, []);
  if (words.length === 0) return false;
  return (head === '*' || head === words[0]) && wordsMatch(rest, words.slice(1));
}

/**
 * The messages of a topic, in arrival order, decoded by the view.
 *
 * Only what arrived since the mark is decoded: a message an earlier run left on the topic, in a
 * format the view does not read, fails nothing it does not measure.
 */
export class TopicObservable<E> extends JournalObservable<E> {
  readonly semanticFamily = 'message' as const;

  constructor(
    readonly name: string,
    private readonly read: () => readonly BusMessage[],
    private readonly decode: (message: TopicMessage) => E,
  ) {
    super();
  }

  override async mark(): Promise<JournalMark> {
    return { at: this.read().length };
  }

  protected entries(): readonly E[] {
    return this.decoded(this.read());
  }

  override async since(mark: JournalMark): Promise<E[]> {
    const all = this.read();
    if (all.length < mark.at) throw rewoundJournal(this.name, mark.at, all.length);
    return [...this.decoded(all.slice(mark.at))];
  }

  private decoded(messages: readonly BusMessage[]): readonly E[] {
    // A deletion has no content to decode: a decode written for a content would fail on none.
    return messages.map((message) => (message.deleted ? (null as E) : this.decode(TopicMessage.of(message))));
  }
}
