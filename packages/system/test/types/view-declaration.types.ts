import { back, Systems } from '../../src/index';
import { message } from '../../src/push/push';
import type { JournalObservable } from '../../src/core/journal';

/** Compiled, never run: a view is declared through `with` or `create`, never by a field of its own. */
type ShippedNews = { orderId: string };

class LiveChannel extends Systems.PushChannel.with({
  name: 'push:live',
  messages: {
    orderShipped: message<ShippedNews>('orderShipped'),
    orderId: message('orderShipped', (payload) => (payload as ShippedNews).orderId),
    raw: message('orderDelivered'),
  },
}) {}
const liveChannel = new LiveChannel();

// The payload, typed as declared; what decode returns; or the payload untyped.
const shipped: JournalObservable<ShippedNews> = liveChannel.messages.orderShipped;
const orderIds: JournalObservable<string> = liveChannel.messages.orderId;
const raw: JournalObservable<unknown> = liveChannel.messages.raw;
void shipped;
void orderIds;
void raw;

declare const rawPayload: typeof raw extends JournalObservable<infer P> ? P : never;
// @ts-expect-error — the payload is unknown until declared: no field to read.
void rawPayload.orderId;

// @ts-expect-error — an undeclared message does not exist.
void liveChannel.messages.orderCancelled;

// @ts-expect-error — no name.
Systems.PushChannel.with({ messages: {} });

void Systems.Browser.create({ name: 'ui' });

// The former field form: extending the family itself leaves a class nobody can build.
class FieldDeclared extends Systems.PushChannel {
  readonly name = 'push:live';
}
// @ts-expect-error — its constructor belongs to the declaration.
new FieldDeclared();

class FieldDeclaredDatabase extends Systems.SqlDatabase {
  readonly name = 'db:shop';
}
// @ts-expect-error — the same for every family.
new FieldDeclaredDatabase();

class FieldDeclaredBrowser extends Systems.Browser {
  readonly name = 'ui';
}
// @ts-expect-error — the browser too.
new FieldDeclaredBrowser();

// A push view sends through its driver, which stays its own.
class SendingChannel extends Systems.PushChannel.with({ name: 'push:live', messages: {} }) {
  async mute(orderId: string): Promise<void> {
    await this.driver.send('mute', { orderId });
  }
}
const sendingChannel = new SendingChannel();
void sendingChannel.mute('o-1');
// @ts-expect-error — the driver is not part of what a phrase reaches.
void sendingChannel.driver;

// Each transport takes only its own options.
back().withPush('websocket', { url: 'ws://localhost/live', protocols: ['bearer', 'token'], subjectField: 'type' });
back().withPush('sse', { url: 'http://localhost/live/events', headers: { authorization: 'Bearer token' } });
back().withPush('socket.io', { url: 'http://localhost', headers: { authorization: 'Bearer token' } });
// @ts-expect-error — protocols belong to a WebSocket.
back().withPush('sse', { url: 'http://localhost/live/events', protocols: ['bearer'] });
// @ts-expect-error — socket.io names its messages itself.
back().withPush('socket.io', { url: 'http://localhost', subjectField: 'type' });
// @ts-expect-error — a field or a codec, not both.
back().withPush('websocket', { url: 'ws://localhost/live', subjectField: 'type', codec: { read: () => undefined, write: () => '' } });
