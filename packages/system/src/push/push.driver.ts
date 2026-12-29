import type { PushClient, PushedMessage } from './push-client';
import { JournalObservable } from '../core/journal';
import { announceSentToService } from '../core/sent-to-service';
import { channelNotObserved, isChannelNotObserved, isConnectionRefused } from './channel-not-observed';

/**
 * A push is a journal, like a Kafka topic: nothing is rewritten, so the delta is exact. One connection serves every
 * system of the family, each reading its share by subject: a client per subject would multiply connections for nothing.
 * It lasts a scenario: a room or an identity taken in one, a push late from it, must not reach the next.
 */
export class PushDriver {
  private readonly received: PushedMessage[] = [];
  private opening: Promise<void> | null = null;
  private closing = false;
  private cut: Error | undefined;
  private refused: { readonly cause: string; readonly error: Error } | undefined;
  // What a connection already ended still delivers or reports belongs to no scenario.
  private connection = 0;

  /** @internal */
  static of(client: PushClient): PushDriver {
    return new PushDriver(client);
  }

  private constructor(private readonly client: PushClient) {}

  /**
   * Call before the scenario's act: a connection opened after the When would miss what it pushed. Memoized until the
   * scenario ends: two `open` would double every message, and concurrent callers await the same handshake. A refused
   * opening does not fail: a scenario that never reads the channel, a dependency's outage for one, must still pass.
   * @internal
   */
  watch(): Promise<void> {
    if (this.opening === null) {
      const connection = ++this.connection;
      this.opening = this.client
        .open(
          (message) => {
            if (connection === this.connection) this.received.push(message);
          },
          (reason) => {
            if (connection === this.connection) this.noteCut(reason);
          },
        )
        .catch((error: unknown) => {
          if (!isConnectionRefused(error)) throw error;
          if (connection === this.connection) this.noteRefused(error as Error);
        });
    }
    return this.opening;
  }

  /** @internal Why the scenario's connection was refused, for the end of the run to say; undefined when it opened. */
  refusal(): string | undefined {
    return this.refused?.cause;
  }

  /** @internal Closes the scenario's connection, once its measures are read: the next `watch` opens a new one, empty. */
  async endScenario(): Promise<void> {
    if (this.opening === null) return;
    const opening = this.opening;
    this.opening = null;
    this.connection += 1;
    this.received.length = 0;
    this.cut = undefined;
    this.refused = undefined;
    await opening.catch(() => undefined);
    await this.client.close();
  }

  /**
   * Between campaigns, not between scenarios: a When is scoped by mark, and emptying mid-observation makes the delta
   * fail rather than lie (see `JournalObservable.since`).
   * @internal
   */
  reset(): void {
    this.received.length = 0;
  }

  /** A refused or cut connection makes the read fail. */
  collected(): readonly PushedMessage[] {
    if (this.refused !== undefined) throw this.refused.error;
    if (this.cut !== undefined) throw this.cut;
    return this.received;
  }

  /** `decode` unwraps the project's envelope (with socket.io, often `{ ...body, type: 'data' }`), unknown to the library. */
  subject(name: string): SubjectObservable<PushedMessage>;
  subject<E>(name: string, decode: (message: PushedMessage) => E): SubjectObservable<E>;
  subject<E>(
    name: string,
    decode?: (message: PushedMessage) => E,
  ): SubjectObservable<E | PushedMessage> {
    return new SubjectObservable<E | PushedMessage>(
      `ws:${name}`,
      () => this.collected().filter((message) => message.subject === name),
      decode ?? ((message) => message),
    );
  }

  /** Sends on the connection the views share, opened first if nothing opened it yet. */
  async send(subject: string, body: unknown): Promise<void> {
    if (this.client.send === undefined) throw new Error(`The push client cannot send "${subject}": give it a send(subject, body) method.`);
    await this.watch();
    if (this.refused !== undefined) throw this.refused.error;
    await this.client.send(subject, body);
    announceSentToService({ kind: 'push', subject, body });
  }

  /** @internal */
  close(): Promise<void> {
    this.closing = true;
    return this.client.close();
  }

  private noteRefused(cause: Error): void {
    this.refused = { cause: cause.message, error: channelNotObserved(cause) };
  }

  // The first cause wins: a client may report an error, then the close that follows it.
  private noteCut(reason: string): void {
    if (this.closing || this.cut !== undefined) return;
    this.cut = channelCut(reason, new Date());
  }
}

function channelCut(reason: string, at: Date): Error {
  return new Error(
    `${reason} It closed at ${at.toTimeString().slice(0, 8)}: nothing pushed since was received, so this step cannot ` +
      'say what was or was not pushed. The library does not reconnect: run again once the channel holds.',
  );
}

export class SubjectObservable<E> extends JournalObservable<E> {
  readonly semanticFamily = 'message' as const;

  constructor(
    readonly name: string,
    private readonly read: () => readonly PushedMessage[],
    private readonly decode: (message: PushedMessage) => E,
  ) {
    super();
  }

  /** A channel the scenario could not open is marked empty: the act begins, and each read fails on the refusal. */
  override async mark(): Promise<{ at: number }> {
    try {
      return await super.mark();
    } catch (error) {
      if (isChannelNotObserved(error)) return { at: 0 };
      throw error;
    }
  }

  protected entries(): readonly E[] {
    return this.read().map(this.decode);
  }

  protected override sentEntries(): readonly unknown[] {
    return this.read().map((message) => message.body);
  }
}
