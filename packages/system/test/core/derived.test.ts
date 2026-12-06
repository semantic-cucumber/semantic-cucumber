import { describe, expect, it } from 'vitest';
import { derived, readsWatchedSource, sourceOf } from '../../src/core/derived';
import { together } from '../../src/core/composite';
import { JournalObservable } from '../../src/core/journal';
import { assertNoChange } from '../../src/core/delta';

interface Envelope {
  readonly event: string;
  readonly payload: { readonly notification?: { id: string; type: string } };
}

class Socket extends JournalObservable<Envelope> {
  readonly name = 'socket:customer';
  private readonly received: Envelope[] = [];
  reads = 0;

  push(envelope: Envelope): void {
    this.received.push(envelope);
  }

  protected entries(): readonly Envelope[] {
    this.reads += 1;
    return this.received;
  }
}

const customerNotifications = (socket: Socket) =>
  derived(socket, 'customerNotifications', (envelopes: Envelope[]) =>
    envelopes
      .filter((envelope) => envelope.event === 'newCustomerNotification')
      .map((envelope) => envelope.payload.notification!),
  );

const envelope = (event: string, id: string, type = 'shipped'): Envelope => ({
  event,
  payload: { notification: { id, type } },
});

describe('a derived slice', () => {
  it('returns what the projection draws from the delta, not the envelope', async () => {
    const socket = new Socket();
    const pushed = customerNotifications(socket);

    const mark = await pushed.mark();
    socket.push(envelope('newCustomerNotification', 'n1'));
    socket.push(envelope('somethingElse', 'n2'));

    expect(await pushed.since(mark)).toEqual([{ id: 'n1', type: 'shipped' }]);
  });

  it('is named after its source, so the check says where it comes from', () => {
    expect(customerNotifications(new Socket()).name).toBe(
      'socket:customer.customerNotifications',
    );
  });

  // The observation credits the source of a slice a phrase read.
  it('gives its source, hidden from a walk over its properties', () => {
    const socket = new Socket();
    const slice = derived(socket, 'all', (entries) => entries);

    expect(sourceOf(slice)).toBe(socket);
    expect(Object.values(Object.getOwnPropertyDescriptors(slice)).some((descriptor) => descriptor.value === socket)).toBe(false);
  });

  it('gives no source for an observable that is not derived', () => {
    expect(sourceOf(new Socket())).toBeUndefined();
  });

  // A derived slice changes what is read, not what observing costs: a derived journal stays always watched.
  it('keeps the shape of its source', () => {
    expect(customerNotifications(new Socket()).form).toBe('journal');
  });

  // Without sharing, three slices of one table would make three queries at three instants.
  it('reads the source once for simultaneous marks', async () => {
    const socket = new Socket();
    const one = customerNotifications(socket);
    const other = derived(socket, 'toutes', (envelopes: Envelope[]) => envelopes.length);

    await Promise.all([one.mark(), other.mark()]);

    expect(socket.reads).toBe(1);
  });

  it('reads again for a later mark', async () => {
    const socket = new Socket();
    const pushed = customerNotifications(socket);

    await pushed.mark();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await pushed.mark();

    expect(socket.reads).toBe(2);
  });

  it('works with none(), like any slice', async () => {
    const socket = new Socket();
    const pushed = customerNotifications(socket);

    const mark = await pushed.mark();
    socket.push(envelope('somethingElse', 'n2'));

    const delta = await pushed.since(mark);

    expect(delta).toEqual([]);
    expect(() => assertNoChange(delta)).not.toThrow();
  });

  // Projecting on read lets `within` replay a sentence and measure again from the same point.
  it('projects on read, not once and for all', async () => {
    const socket = new Socket();
    const pushed = customerNotifications(socket);

    const mark = await pushed.mark();
    expect(await pushed.since(mark)).toEqual([]);

    await new Promise((resolve) => setTimeout(resolve, 5));
    socket.push(envelope('newCustomerNotification', 'n3'));

    expect(await pushed.since(mark)).toEqual([{ id: 'n3', type: 'shipped' }]);
  });
});

describe('a derived slice whose source is watched', () => {
  const socketNamed = (name: string) => Object.assign(new Socket(), { name });
  const watching = (...watched: unknown[]) => (observable: unknown) => watched.includes(observable);
  const slice = (source: Parameters<typeof derived>[0]) => derived(source, 'slice', (delta) => delta);

  it('reads a watched source when every part of the parts read together is watched, however nested', () => {
    const [orders, payments, refunds] = [socketNamed('orders'), socketNamed('payments'), socketNamed('refunds')];
    const nested = slice(together('all', orders, together('money', payments, refunds)));

    expect(readsWatchedSource(nested, watching(orders, payments, refunds))).toBe(true);
    expect(readsWatchedSource(nested, watching(orders, payments))).toBe(false);
  });

  it('reads a watched source through a slice of a slice', () => {
    const orders = socketNamed('orders');

    expect(readsWatchedSource(slice(slice(orders)), watching(orders))).toBe(true);
  });

  it('reads none when it is no slice, or when nothing it reads is watched', () => {
    const orders = socketNamed('orders');

    expect(readsWatchedSource(orders, watching(orders))).toBe(false);
    expect(readsWatchedSource(slice(orders), watching())).toBe(false);
  });
});
