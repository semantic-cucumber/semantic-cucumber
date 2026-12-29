import { afterEach, describe, expect, it } from 'vitest';
import avro from 'avsc';
import { MessageBusSystem, topic, type TopicDeclarations } from '../../src/bus/message-bus';
import { MessageBusDriver } from '../../src/bus/message-bus.driver';
import { forgetDrivers, openBuses, useDrivers } from '../../src/drivers/driver-registry';
import { fakeBus } from '../support/fake-bus';
import { WATCH_VIEW } from '../../src/core/view-lifecycle';

const decode = (message: { json<T>(): T }) => message.json<{ type: string }>().type;

class ShipmentEvents extends MessageBusSystem.with({
  name: 'bus:shipment',
  topics: {
    shipment: topic('shipment', decode),
    orderNotification: topic('orderNotification', decode),
  },
}) {}

afterEach(() => forgetDrivers());

describe('Systems.MessageBus.with', () => {
  it('builds without any driver injected, as a corpus module loads before initSemantics', () => {
    expect(() => ShipmentEvents.create()).not.toThrow();
  });

  // The engine never shows: the report reads the same on Kafka and on RabbitMQ.
  it('names each journal after its business topic, without engine nor prefix', () => {
    expect(ShipmentEvents.create().topics.shipment.name).toBe('bus:shipment');
  });

  it('subscribes the topics of every view once, through the bus of the infra', async () => {
    const { client, subscriptions } = fakeBus();
    useDrivers({ bus: { default: MessageBusDriver.of(client, { topicPrefix: 'shop' }) } });
    const notifications = MessageBusSystem.create({ name: 'bus:notification', topics: { orderNotification: topic('orderNotification') } });

    await ShipmentEvents.create()[WATCH_VIEW]();
    await notifications[WATCH_VIEW]();
    await openBuses();

    expect(subscriptions).toEqual([['shop.shipment', 'shop.orderNotification']]);
  });

  it('reads its topic from the bus it names, decoded', async () => {
    const audit = MessageBusDriver.of(fakeBus().client);
    const { client } = fakeBus();
    useDrivers({ bus: { default: MessageBusDriver.of(client), audit } });
    const auditEvents = MessageBusSystem.create({ name: 'bus:audit', bus: 'audit', topics: { trail: topic('trail', decode) } });

    await auditEvents[WATCH_VIEW]();
    await openBuses();
    const mark = await auditEvents.topics.trail.mark();
    await audit.publish('trail', { type: 'Logged' });

    expect(await auditEvents.topics.trail.since(mark)).toEqual(['Logged']);
  });

  it('reads no driver when it declares no topic', async () => {
    await expect(MessageBusSystem.create({ name: 'bus:silent', topics: {} })[WATCH_VIEW]()).resolves.toBeUndefined();
  });

  it('says which bus is missing, and for which view', async () => {
    await expect(ShipmentEvents.create()[WATCH_VIEW]()).rejects.toThrow(/No bus \(the default one\) in the infra, needed by the view "bus:shipment".*withBus/);
  });

  it('says which named bus is missing', async () => {
    const audit = MessageBusSystem.create({ name: 'bus:audit', bus: 'audit', topics: { trail: topic('trail') } });

    await expect(audit.topics.trail.mark()).rejects.toThrow(/No bus "audit".*withBus\('audit', /);
  });
});

/** A view on the default bus of a fake broker, subscribed: what `publish` sends, its topics collect. */
async function observed<T extends TopicDeclarations>(topics: T) {
  const driver = MessageBusDriver.of(fakeBus().client);
  useDrivers({ bus: { default: driver } });
  const view = MessageBusSystem.create({ name: 'bus:observed', topics });
  await view[WATCH_VIEW]();
  await openBuses();
  return { driver, topics: view.topics };
}

describe('reading the messages of a topic', () => {
  it('reads the body as JSON when the topic declares no decode', async () => {
    const { driver, topics } = await observed({ trail: topic<{ type: string }>('trail') });
    const mark = await topics.trail.mark();

    await driver.publish('trail', { type: 'Logged' });

    expect(await topics.trail.since(mark)).toEqual([{ type: 'Logged' }]);
  });

  // Falling back on the text would hide a wrong declaration until an assertion fails far from it.
  it('fails, naming the topic and showing the start of the body, when a message without decode is not JSON', async () => {
    const { driver, topics } = await observed({ trail: topic('trail') });
    const mark = await topics.trail.mark();

    await driver.publish('trail', 'not json at all');

    await expect(topics.trail.since(mark)).rejects.toThrow(/"trail".*not JSON.*not json at all/s);
  });

  it('never quotes a broken message that opens like JSON, which may hold a secret', async () => {
    const { driver, topics } = await observed({ trail: topic('trail') });
    const mark = await topics.trail.mark();

    await driver.publish('trail', '{"password":hunter2}');

    await expect(topics.trail.since(mark)).rejects.toThrow(expect.objectContaining({ message: expect.not.stringContaining('hunter2') }));
  });

  it('decodes only what arrived since the mark: an earlier message that is not JSON fails nothing', async () => {
    const { driver, topics } = await observed({ trail: topic('trail') });
    await driver.publish('trail', 'left by another run');
    const mark = await topics.trail.mark();

    await driver.publish('trail', { type: 'Logged' });

    expect(await topics.trail.since(mark)).toEqual([{ type: 'Logged' }]);
  });

  it('gives decode the bytes, the text, the key and the headers of the message', async () => {
    const { driver, topics } = await observed({
      trail: topic('trail', (message) => ({
        bytes: [...message.value],
        text: message.text(),
        key: message.keyText(),
        headers: message.headers,
      })),
    });
    const mark = await topics.trail.mark();

    await driver.publish('trail', 'é', 'k-1', { source: 'orders' });

    expect(await topics.trail.since(mark)).toEqual([{ bytes: [0xc3, 0xa9], text: 'é', key: 'k-1', headers: { source: 'orders' } }]);
  });

  it('reads no key as null', async () => {
    const { driver, topics } = await observed({ trail: topic('trail', (message) => message.keyText()) });
    const mark = await topics.trail.mark();

    await driver.publish('trail', {});

    expect(await topics.trail.since(mark)).toEqual([null]);
  });

  // The documented case: Avro behind the Confluent header (a zero byte, then the schema id).
  it('reads an Avro message through its decode, from the bytes left intact', async () => {
    const orderConfirmed = avro.Type.forSchema({
      type: 'record',
      name: 'OrderConfirmed',
      fields: [
        { name: 'orderId', type: 'string' },
        { name: 'quantity', type: 'int' },
      ],
    });
    const confluentHeader = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x2a]);
    const { driver, topics } = await observed({
      orders: topic('orders', (message) => orderConfirmed.fromBuffer(Buffer.from(message.value.subarray(5))) as { orderId: string; quantity: number }),
    });
    const mark = await topics.orders.mark();

    await driver.publish('orders', new Uint8Array(Buffer.concat([confluentHeader, orderConfirmed.toBuffer({ orderId: 'o-1', quantity: 3 })])));

    expect(await topics.orders.since(mark)).toEqual([{ orderId: 'o-1', quantity: 3 }]);
  });
});
