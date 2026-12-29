import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { afterEach, describe, expect, it } from 'vitest';
import { PushDriver } from '../../src/push/push.driver';
import { PushChannelSystem, pushMessage } from '../../src/push/push';
import { Drivers } from '../../src/drivers/drivers';
import { useDrivers, forgetDrivers, pushDriver } from '../../src/drivers/driver-registry';
import { Systems } from '../../src/index';
import type { PushClient, PushedMessage } from '../../src/push/push-client';
import { SENT_TO_SERVICE_CHANNEL } from '../../src/core/sent-to-service';
import { sentOf } from '../../src/core/journal';
import { connectionRefused, isChannelNotObserved } from '../../src/push/channel-not-observed';
import { END_VIEW_SCENARIO, WATCH_VIEW } from '../../src/core/view-lifecycle';

function fakeClient() {
  let deliver: ((message: PushedMessage) => void) | null = null;
  let reportClosed: ((reason: string) => void) | undefined;
  let opens = 0;
  let closed = false;

  const client: PushClient = {
    async open(onMessage, onClosed) {
      opens += 1;
      deliver = onMessage;
      reportClosed = onClosed;
    },
    async close() {
      closed = true;
      reportClosed?.('The push channel ws://live closed (code 1000).');
    },
  };

  const push = (subject: string, body: unknown): void => deliver?.({ subject, body });
  const drop = (reason: string): void => reportClosed?.(reason);
  return { client, push, drop, opens: () => opens, wasClosed: () => closed };
}

describe('PushDriver', () => {
  // A connection taken after the act would miss what it pushed, and two openings would double every message.
  it('opens the connection only once, even when called several times', async () => {
    const { client, opens } = fakeClient();
    const driver = PushDriver.of(client);

    await driver.watch();
    await driver.watch();

    expect(opens()).toBe(1);
  });

  describe('a subject as an observable slice', () => {
    it('returns only the messages that appeared since the mark', async () => {
      const { client, push } = fakeClient();
      const driver = PushDriver.of(client);
      await driver.watch();
      push('orderStatusUpdated', { orderId: 'order-1' });

      const subject = driver.subject('orderStatusUpdated');
      const mark = await subject.mark();
      push('orderStatusUpdated', { orderId: 'order-2' });

      const appeared = await subject.since(mark);

      expect(appeared).toEqual([{ subject: 'orderStatusUpdated', body: { orderId: 'order-2' } }]);
    });

    it('ignores what is pushed under another subject', async () => {
      const { client, push } = fakeClient();
      const driver = PushDriver.of(client);
      await driver.watch();

      const subject = driver.subject('orderStatusUpdated');
      const mark = await subject.mark();
      push('productRemoved', { sku: 'p-1' });

      expect(await subject.since(mark)).toEqual([]);
    });

    // The envelope belongs to the project: the library returns the message, the business view makes it what the
    // domain calls a notification.
    it('returns what the project decodes', async () => {
      const { client, push } = fakeClient();
      const driver = PushDriver.of(client);
      await driver.watch();

      const subject = driver.subject(
        'orderStatusUpdated',
        (message) => (message.body as { orderId: string }).orderId,
      );
      const mark = await subject.mark();
      push('orderStatusUpdated', { orderId: 'order-42' });

      expect(await subject.since(mark)).toEqual(['order-42']);
    });

    it('is named after the subject, prefixed by the transport', () => {
      const { client } = fakeClient();

      expect(PushDriver.of(client).subject('productRemoved').name).toBe('ws:productRemoved');
    });

    // Emptying during an observation fails the delta rather than falsifying it.
    it('refuses to measure when the collector was emptied in between', async () => {
      const { client, push } = fakeClient();
      const driver = PushDriver.of(client);
      await driver.watch();
      push('orderStatusUpdated', {});

      const subject = driver.subject('orderStatusUpdated');
      const mark = await subject.mark();
      driver.reset();

      await expect(subject.since(mark)).rejects.toThrowError(/cleared during the observation/);
    });
  });

  it('collects everything received, all subjects together', async () => {
    const { client, push } = fakeClient();
    const driver = PushDriver.of(client);
    await driver.watch();

    push('productCreated', { a: 1 });
    push('productRemoved', { b: 2 });

    expect(driver.collected()).toHaveLength(2);
  });

  it('closes the client it was given', async () => {
    const { client, wasClosed } = fakeClient();

    await PushDriver.of(client).close();

    expect(wasClosed()).toBe(true);
  });
});

describe('pushDriver (registry)', () => {
  afterEach(() => forgetDrivers());

  it('throws, naming the system, when no driver is plugged in', () => {
    expect(() => pushDriver()).toThrowError(/a push channel/);
  });

  it('returns the injected driver', () => {
    const { client } = fakeClient();
    const driver = PushDriver.of(client);
    useDrivers({ push: driver });

    expect(pushDriver()).toBe(driver);
  });
});

describe('Systems.PushChannel', () => {
  afterEach(() => forgetDrivers());

  it('is the PushChannelSystem family class', () => {
    expect(Systems.PushChannel).toBe(PushChannelSystem);
  });

  it('carries the push family', () => {
    expect(Systems.PushChannel.create({ name: 'push:client', messages: {} }).family).toBe('push');
  });

  // The library calls `watch` before the first scenario; the system delegates to the injected driver.
  it('opens the connection of the injected driver', async () => {
    const { client, opens } = fakeClient();
    useDrivers({ push: Drivers.push(client) });

    await Systems.PushChannel.create({ name: 'push:client', messages: {} })[WATCH_VIEW]();

    expect(opens()).toBe(1);
  });

  // The notices read `ws:supportAccessGranted` for the system `push:customer`.
  it('names its messages after itself and their subject as soon as it is built, before any driver', () => {
    forgetDrivers();

    const push = Systems.PushChannel.create({ name: 'push:customer', messages: { granted: pushMessage('supportAccessGranted') } });

    expect(push.messages.granted.name).toBe('push:customer:supportAccessGranted');
  });

  it('keeps the behaviour a subclass of with adds', () => {
    class CustomerPush extends Systems.PushChannel.with({ name: 'push:customer', messages: { granted: pushMessage('supportAccessGranted') } }) {
      grantedName(): string {
        return this.messages.granted.name;
      }
    }

    expect(CustomerPush.create().grantedName()).toBe('push:customer:supportAccessGranted');
  });

  it('throws a clear sentence on the first mark when no driver is plugged in', async () => {
    forgetDrivers();
    const push = Systems.PushChannel.create({ name: 'push:client', messages: { orderStatus: pushMessage<{ orderId: string }>('orderStatusUpdated') } });

    await expect(push.messages.orderStatus.mark()).rejects.toThrow(/driver.*push/i);
  });

  // Built at import, before initSemantics injects the driver: the journal reads it on use only.
  it('resolves the driver on use and returns only the payload of the messages of its subject', async () => {
    const { client, push } = fakeClient();
    const view = Systems.PushChannel.create({ name: 'push:client', messages: { orderStatus: pushMessage<{ orderId: string }>('orderStatusUpdated') } });

    const driver = PushDriver.of(client);
    useDrivers({ push: driver });
    await view[WATCH_VIEW]();

    const mark = await view.messages.orderStatus.mark();
    push('orderStatusUpdated', { orderId: 'o1' });
    push('other', { orderId: 'o2' });

    expect(await view.messages.orderStatus.since(mark)).toEqual([{ orderId: 'o1' }]);
  });

  // An envelope of the project's own: decode receives the body the client set beside the subject.
  it('returns what decode draws from the payload', async () => {
    const { client, push } = fakeClient();
    useDrivers({ push: Drivers.push(client) });
    const view = Systems.PushChannel.create({
      name: 'push:client',
      messages: { removed: pushMessage('productRemoved', (body) => (body as { data: { sku: string } }).data.sku) },
    });
    await view[WATCH_VIEW]();

    const mark = await view.messages.removed.mark();
    push('productRemoved', { data: { sku: 'p1' } });

    expect(await view.messages.removed.since(mark)).toEqual(['p1']);
  });

  it('keeps beside what decode draws the bodies as they were pushed, for the report to compare services by them', async () => {
    const { client, push } = fakeClient();
    useDrivers({ push: Drivers.push(client) });
    const view = Systems.PushChannel.create({
      name: 'push:client',
      messages: { removed: pushMessage('productRemoved', (body) => (body as { data: { sku: string } }).data.sku) },
    });
    await view[WATCH_VIEW]();

    push('productRemoved', { data: { sku: 'p0' } });
    const mark = await view.messages.removed.mark();
    push('productRemoved', { data: { sku: 'p1' } });

    const delta = await view.messages.removed.since(mark);
    expect(sentOf(delta)).toEqual([{ data: { sku: 'p1' } }]);
    expect(JSON.stringify(delta)).toBe('["p1"]');
  });
});

describe('a push view that sends to the server', () => {
  afterEach(() => forgetDrivers());

  function sendingClient() {
    const sent: PushedMessage[] = [];
    let opens = 0;
    const client: PushClient = {
      async open() {
        opens += 1;
      },
      async close() {},
      async send(subject, body) {
        sent.push({ subject, body });
      },
    };
    return { client, sent, opens: () => opens };
  }

  it('hands the subject and the body to the client, on the connection the views share', async () => {
    const { client, sent, opens } = sendingClient();
    const driver = PushDriver.of(client);
    await driver.watch();

    await driver.send('mute', { orderId: 'o-1' });

    expect(sent).toEqual([{ subject: 'mute', body: { orderId: 'o-1' } }]);
    expect(opens()).toBe(1);
  });

  it('announces what it sent and with what, for whoever measures what the service receives', async () => {
    const { client } = sendingClient();
    const announced: unknown[] = [];
    const listener = (message: unknown) => announced.push(message);
    subscribe(SENT_TO_SERVICE_CHANNEL, listener);
    try {
      await PushDriver.of(client).send('mute', { orderId: 'o-1' });
    } finally {
      unsubscribe(SENT_TO_SERVICE_CHANNEL, listener);
    }

    expect(announced).toEqual([{ kind: 'push', subject: 'mute', body: { orderId: 'o-1' } }]);
  });

  it('opens the connection first when nothing opened it yet', async () => {
    const { client, sent, opens } = sendingClient();

    await PushDriver.of(client).send('mute', { orderId: 'o-1' });

    expect(opens()).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it('is reached by a method of the view, through its driver', async () => {
    const { client, sent } = sendingClient();
    useDrivers({ push: Drivers.push(client) });
    class LiveChannel extends Systems.PushChannel.with({ name: 'push:live', messages: {} }) {
      async mute(orderId: string): Promise<void> {
        await this.driver.send('mute', { orderId });
      }
    }

    await LiveChannel.create().mute('o-1');

    expect(sent).toEqual([{ subject: 'mute', body: { orderId: 'o-1' } }]);
  });

  it('names the port to complete when the client only receives', async () => {
    const { client } = fakeClient();

    await expect(PushDriver.of(client).send('mute', { orderId: 'o-1' })).rejects.toThrow(
      'The push client cannot send "mute": give it a send(subject, body) method.',
    );
  });
});

describe('a connection that drops', () => {
  // Without it, every absence of a push would pass and every expected push would fail as "nothing received".
  it('fails every later read, naming the cut instead of reading an empty channel', async () => {
    const { client, drop } = fakeClient();
    const driver = PushDriver.of(client);
    await driver.watch();
    const subject = driver.subject('orderShipped');

    drop('The push channel ws://live closed (code 1006).');

    expect(() => driver.collected()).toThrow(/^The push channel ws:\/\/live closed \(code 1006\)\. It closed at \d\d:\d\d:\d\d: nothing pushed since was received/);
    await expect(subject.mark()).rejects.toThrow('The push channel ws://live closed (code 1006).');
  });

  it('keeps the first cause when the client reports the end twice', async () => {
    const { client, drop } = fakeClient();
    const driver = PushDriver.of(client);
    await driver.watch();

    drop('The push channel ws://live closed (code 1006).');
    drop('The push channel ws://live closed (code 1000).');

    expect(() => driver.collected()).toThrow('The push channel ws://live closed (code 1006).');
  });

  it('is not a connection the library closed itself', async () => {
    const { client } = fakeClient();
    const driver = PushDriver.of(client);
    await driver.watch();

    await driver.close();

    expect(driver.collected()).toEqual([]);
  });
});

describe('a connection the server refuses', () => {
  function refusingClient() {
    let opens = 0;
    const client: PushClient = {
      async open() {
        opens += 1;
        throw connectionRefused('The push channel http://live refused the connection (401 Unauthorized).');
      },
      async send() {},
      async close() {},
    };
    return { client, opens: () => opens };
  }

  // A scenario that never looks at the channel, a dependency's outage for one, must still be able to pass.
  it('lets the scenario go on, the watch resolving', async () => {
    const driver = PushDriver.of(refusingClient().client);

    await expect(driver.watch()).resolves.toBeUndefined();
  });

  // A missing client package or a wrong transport is a setup to fix, not a server's answer: it fails as it did.
  it('still fails the watch on an error that is no refusal', async () => {
    const driver = PushDriver.of({
      async open() {
        throw new Error('Install socket.io-client: npm i -D socket.io-client');
      },
      async close() {},
    });

    await expect(driver.watch()).rejects.toThrow('npm i -D socket.io-client');
    expect(driver.refusal()).toBeUndefined();
  });

  it('marks a subject without reading the channel, for the act to begin', async () => {
    const driver = PushDriver.of(refusingClient().client);
    await driver.watch();

    await expect(driver.subject('orderShipped').mark()).resolves.toEqual({ at: 0 });
  });

  // An empty channel would make every absence pass: nobody listened.
  it('fails every read of a subject, naming the refusal and that nothing pushed can be checked', async () => {
    const driver = PushDriver.of(refusingClient().client);
    await driver.watch();
    const subject = driver.subject('orderShipped');
    const mark = await subject.mark();

    const read = subject.since(mark);

    await expect(read).rejects.toThrow('The push channel http://live refused the connection (401 Unauthorized).');
    await expect(read).rejects.toThrow('Nothing pushed in this scenario can be checked, and nothing can be sent on the channel');
    await expect(read).rejects.toThrow('before the first step of the scenario');
  });

  it('fails a read with an error the observation tells apart', async () => {
    const driver = PushDriver.of(refusingClient().client);
    await driver.watch();

    const error = await driver.subject('orderShipped').since({ at: 0 }).catch((caught: unknown) => caught);

    expect(isChannelNotObserved(error)).toBe(true);
    expect(isChannelNotObserved(new Error('another'))).toBe(false);
  });

  it('fails a send, naming the refusal', async () => {
    const driver = PushDriver.of(refusingClient().client);

    await expect(driver.send('mute', {})).rejects.toThrow('refused the connection (401 Unauthorized)');
  });

  it('gives the refusal for the end of the run to announce, and forgets it with the scenario', async () => {
    const { client, opens } = refusingClient();
    const driver = PushDriver.of(client);
    await driver.watch();

    expect(driver.refusal()).toBe('The push channel http://live refused the connection (401 Unauthorized).');
    await driver.endScenario();

    expect(driver.refusal()).toBeUndefined();
    await driver.watch();
    expect(opens()).toBe(2);
  });
});

// 139: a room or an identity taken in a scenario, a push late from it, end with it.
describe('a connection per scenario', () => {
  it('opens a new connection for the next scenario, empty of what the last one received', async () => {
    const { client, push, opens, wasClosed } = fakeClient();
    const driver = PushDriver.of(client);
    await driver.watch();
    push('orderShipped', { orderId: 'o-1' });

    await driver.endScenario();
    await driver.watch();

    expect(wasClosed()).toBe(true);
    expect(opens()).toBe(2);
    expect(driver.collected()).toEqual([]);
  });

  it('keeps nothing the closed connection still delivers, and takes its end for no cut', async () => {
    let deliverToFirst: ((message: PushedMessage) => void) | undefined;
    let closeFirst: ((reason: string) => void) | undefined;
    let opens = 0;
    const client: PushClient = {
      async open(onMessage, onClosed) {
        opens += 1;
        if (opens === 1) {
          deliverToFirst = onMessage;
          closeFirst = onClosed;
        }
      },
      async close() {},
    };
    const driver = PushDriver.of(client);
    await driver.watch();
    await driver.endScenario();
    await driver.watch();

    deliverToFirst!({ subject: 'orderShipped', body: { orderId: 'o-1' } });
    closeFirst!('The push channel ws://live closed (code 1000).');

    expect(driver.collected()).toEqual([]);
  });

  it('still says a connection cut during the scenario that follows', async () => {
    const { client, drop } = fakeClient();
    const driver = PushDriver.of(client);
    await driver.watch();
    await driver.endScenario();
    await driver.watch();

    drop('The push channel ws://live closed (code 1006).');

    expect(() => driver.collected()).toThrow('The push channel ws://live closed (code 1006).');
  });

  it('closes nothing for a scenario that never opened it', async () => {
    const { client, opens, wasClosed } = fakeClient();

    await PushDriver.of(client).endScenario();

    expect(opens()).toBe(0);
    expect(wasClosed()).toBe(false);
  });

  it('ends the scenario of the connection a push view reads, once for every view', async () => {
    const { client, opens } = fakeClient();
    useDrivers({ push: PushDriver.of(client) });
    const live = Systems.PushChannel.create({ name: 'live', messages: { shipped: pushMessage<{ orderId: string }>('orderShipped') } });
    const account = Systems.PushChannel.create({ name: 'account', messages: { muted: pushMessage<{ orderId: string }>('orderMuted') } });

    await live[WATCH_VIEW]();
    await account[WATCH_VIEW]();
    await live[END_VIEW_SCENARIO]();
    await account[END_VIEW_SCENARIO]();
    await live[WATCH_VIEW]();

    expect(opens()).toBe(2);
    forgetDrivers();
  });
});
