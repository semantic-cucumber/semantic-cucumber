import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { StepWatcher } from '../observed-steps';
import type { MessageTouch, Touch } from '../../../model/facts/run/observed-run';

/** A bus of the infra: its tap, and the real topic of a topic named in business terms. */
export interface TappedBus {
  /** The bus's name in the infra, `default` for the bus left unnamed. */
  readonly name: string;
  readonly tap: Adapters.BusTap;
  topicName(topic: string): string;
}

const DECLARED_TOPIC = /^bus:(.+)$/;
// A Confluent Avro value: a zero byte, a four-byte schema id, then the record.
const CONFLUENT_HEADER = 5;

/** The messages a step sent on the broker, on any topic, read by a tap of each bus. */
export class MessageTouches implements StepWatcher {
  private readonly opened = new Set<Adapters.BusTap>();
  private readonly refused = new Map<Adapters.BusTap, string>();
  private readonly late = new Set<string>();

  constructor(
    private readonly buses: () => readonly TappedBus[],
    private readonly declaredTopics: () => readonly string[],
    private readonly maxText: number,
  ) {}

  async start(): Promise<void> {
    this.late.clear();
    for (const bus of this.followed()) {
      if (!this.opened.has(bus.tap) && !(await this.opens(bus))) continue;
      await bus.tap.drain();
    }
  }

  async next(): Promise<readonly Touch[]> {
    const touched: Touch[] = [];
    for (const bus of this.followed()) {
      const { messages, caughtUp } = await bus.tap.drain();
      if (!caughtUp) this.late.add(`bus ${bus.name}: not caught up with the broker at the end of a step; a message may sit on the step after`);
      for (const message of messages) touched.push(this.touchOf(bus, message));
    }
    return touched;
  }

  unwatched(): readonly string[] {
    return [...this.refused.values(), ...this.late];
  }

  private followed(): TappedBus[] {
    return this.buses().filter((bus) => !this.refused.has(bus.tap));
  }

  // A bus the tap cannot follow leaves the others observed: the run says why its messages are missing.
  private async opens(bus: TappedBus): Promise<boolean> {
    try {
      await bus.tap.open();
      this.opened.add(bus.tap);
      return true;
    } catch (error) {
      this.refused.set(bus.tap, `bus ${bus.name}: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  private touchOf(bus: TappedBus, message: Adapters.ObservedMessage): MessageTouch {
    const declared = this.declaredTopics().find((name) => bus.topicName(DECLARED_TOPIC.exec(name)?.[1] ?? '') === message.topic);
    return {
      kind: 'message',
      topic: message.topic,
      partition: message.partition,
      ...(message.key === null ? {} : { key: new TextDecoder().decode(message.key) }),
      ...(message.headers === undefined || Object.keys(message.headers).length === 0 ? {} : { headers: message.headers }),
      ...(message.deleted ? DELETION : valueOf(message.value, this.maxText)),
      ...(declared === undefined ? {} : { systemKey: declared }),
    };
  }
}

const DELETION: Pick<MessageTouch, 'value' | 'encoding'> = { value: null, encoding: 'deletion' };

function valueOf(value: Uint8Array, maxText: number): Pick<MessageTouch, 'value' | 'encoding'> {
  if (value.length > CONFLUENT_HEADER && value[0] === 0) {
    const schemaId = new DataView(value.buffer, value.byteOffset + 1, 4).getUint32(0);
    return { encoding: 'avro', value: { schemaId, base64: Buffer.from(value.subarray(CONFLUENT_HEADER)).toString('base64') } };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(value);
  } catch {
    return { encoding: 'bytes', value: Buffer.from(value).toString('base64') };
  }
  if (text.length > maxText) return { encoding: 'text', value: `${text.slice(0, maxText)}… (${text.length} characters)` };
  try {
    return { encoding: 'json', value: JSON.parse(text) as unknown };
  } catch {
    return { encoding: 'text', value: text };
  }
}

/** What a bus driver gives a tap from. */
export interface TappableBus {
  tap(): Adapters.BusTap | undefined;
  topicName(topic: string): string;
}

/** One tap per bus of the infra, taken on first use and kept for the whole run: each is a connection to close. */
export class BusTaps {
  private readonly taps = new Map<TappableBus, Adapters.BusTap | undefined>();

  constructor(private readonly drivers: () => Readonly<Record<string, TappableBus>>) {}

  buses(): TappedBus[] {
    return Object.entries(this.drivers()).flatMap(([name, driver]) => {
      if (!this.taps.has(driver)) this.taps.set(driver, driver.tap());
      const tap = this.taps.get(driver);
      return tap === undefined ? [] : [{ name, tap, topicName: (topic: string) => driver.topicName(topic) }];
    });
  }

  async close(): Promise<void> {
    await Promise.allSettled([...this.taps.values()].map((tap) => tap?.close()));
  }
}
