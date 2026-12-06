import { BUS_ASSIGNMENT_BOUND_MS } from './message-bus-client';

export interface TopicOffsetsReader {
  fetchTopicOffsets(topic: string): Promise<Array<{ partition: number; low: string; high: string }>>;
}

export interface PartitionEnd {
  readonly partition: number;
  readonly low: number;
  readonly high: number;
}

/** The ends of each partition, read once per backlog question. */
export class PartitionEnds {
  private readonly read = new Map<string, Promise<readonly PartitionEnd[]>>();

  constructor(private readonly admin: TopicOffsetsReader) {}

  of(topic: string): Promise<readonly PartitionEnd[]> {
    const known = this.read.get(topic);
    if (known !== undefined) return known;
    const ends = this.admin
      .fetchTopicOffsets(topic)
      .then((offsets) => offsets.map(({ partition, low, high }) => ({ partition, low: Number(low), high: Number(high) })));
    this.read.set(topic, ends);
    return ends;
  }
}

// librdkafka's RD_KAFKA_RESP_ERR_UNKNOWN_TOPIC_OR_PART.
const UNKNOWN_TOPIC_OR_PARTITION = 3;

/**
 * Where each partition ended when a consumer opened. A consumer reads from the earliest offset, or a message published
 * while its partitions are being assigned would be lost: what lies before these ends was there before it opened, and
 * belongs to no scenario.
 */
export class EndsAtOpening {
  private constructor(private readonly ends: ReadonlyMap<string, number>) {}

  /** A topic that does not exist yet has no end: created during the run, it is read from its start. */
  static async read(admin: TopicOffsetsReader, topics: readonly string[]): Promise<EndsAtOpening> {
    const ends = new Map<string, number>();
    const partitionEnds = new PartitionEnds(admin);
    for (const topic of topics) {
      for (const { partition, high } of await endsOfExistingTopic(partitionEnds, topic)) ends.set(`${topic}:${partition}`, high);
    }
    return new EndsAtOpening(ends);
  }

  precedes(topic: string, partition: number, offset: number): boolean {
    return offset < (this.ends.get(`${topic}:${partition}`) ?? 0);
  }

  partitions(): ReadonlyMap<string, number> {
    return this.ends;
  }
}

export async function endsOfExistingTopic(partitionEnds: PartitionEnds, topic: string): Promise<readonly PartitionEnd[]> {
  try {
    return await partitionEnds.of(topic);
  } catch (error) {
    if ((error as { code?: unknown }).code === UNKNOWN_TOPIC_OR_PARTITION) return [];
    throw error;
  }
}

/** The next offset the suite's consumer expects, per partition. */
export class SuitePositions {
  private readonly next = new Map<string, number>();

  /** What preceded the subscription is not waited for: the suite is not behind on it. */
  startAt(opening: EndsAtOpening): void {
    for (const [at, end] of opening.partitions()) this.next.set(at, end);
  }

  /** Reading what preceded the subscription leaves the position where the subscription put it. */
  read(topic: string, partition: number, offset: string): void {
    const at = `${topic}:${partition}`;
    this.next.set(at, Math.max(this.next.get(at) ?? 0, Number(offset) + 1));
  }

  /** A partition with no end at the subscription stands at its low mark: the consumer starts from the earliest offset. */
  async behind(topic: string, ends: PartitionEnds): Promise<boolean> {
    for (const end of await endsOfExistingTopic(ends, topic)) {
      if (end.high > (this.next.get(`${topic}:${end.partition}`) ?? end.low)) return true;
    }
    return false;
  }
}

/**
 * The watched topics the consumer has not been assigned yet, a topic created during the run above all. Each is waited for
 * once in the run: a partition another member of a shared group holds is never assigned, and waiting for it would add
 * the assignment bound to every scenario.
 */
export class AwaitedAssignments {
  private readonly firstAwaitedAt = new Map<string, number>();

  awaits(topic: string, assigned: boolean, now = Date.now()): boolean {
    if (assigned) return false;
    const since = this.firstAwaitedAt.get(topic) ?? now;
    this.firstAwaitedAt.set(topic, since);
    return now - since <= BUS_ASSIGNMENT_BOUND_MS;
  }
}
