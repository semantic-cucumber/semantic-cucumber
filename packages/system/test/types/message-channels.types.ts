import { back, pushMessage, topic, type FrameConvention, type MessageBusDeclaration, type MessageDeclaration, type MessageFactory, type MessageGroup, type PublishMessage, type PushChannelDeclaration, type PushTransport, type PushTransports, type ServerSentEventsPush, type SocketIoAuth, type SocketIoPush, type TopicDeclaration, type TopicDeclarations, type TopicGroup, type TopicMessage, type WebSocketPush } from '../../src/index';
import { type MessageBusDriverOptions, type SettleClock, type Settling } from '../../src/bus/message-bus.driver';
import type { Adapters } from '../../src/adapters';

/** Compiled, never run: a `@ts-expect-error` that stops being true, on a type that lets anything through, becomes an error itself. */
interface OrderShipped {
  readonly orderId: string;
}

const shipmentTopics = { shipments: topic<OrderShipped>('shipments') };

export const shipmentTopic: TopicDeclaration<OrderShipped> = { topic: 'shipments', decode: (received) => received.json<OrderShipped>() };
// @ts-expect-error — a topic decodes its messages to what it declares.
export const topicOfTexts: TopicDeclaration<OrderShipped> = { topic: 'shipments', decode: (received: TopicMessage) => received.text() };

export const declaredTopics: TopicDeclarations = shipmentTopics;
// @ts-expect-error — a topic is declared, not only named.
export const namedTopics: TopicDeclarations = { shipments: 'shipments' };

declare const topicGroup: TopicGroup<typeof shipmentTopics>;
export const shippedOrders: Promise<OrderShipped[]> = topicGroup.shipments.since({ at: 0 });
// @ts-expect-error — an undeclared topic does not exist.
void topicGroup.refunds;

export const shipmentBus: MessageBusDeclaration<typeof shipmentTopics> = { name: 'bus:shipping', bus: 'audit', topics: shipmentTopics };
// @ts-expect-error — a bus view declares its topics.
export const busWithoutTopics: MessageBusDeclaration<typeof shipmentTopics> = { name: 'bus:shipping' };

export const travellingMessage: Adapters.BusMessage = { topic: 'shop.shipments', key: null, value: new Uint8Array([123, 125]) };
// @ts-expect-error — a message travels as bytes.
export const travellingText: Adapters.BusMessage = { topic: 'shop.shipments', key: null, value: '{}' };

export const observedMessage: Adapters.ObservedMessage = { ...travellingMessage, partition: 0, offset: 12 };
// @ts-expect-error — a message a tap read says where it lies in its topic.
export const messageOfNowhere: Adapters.ObservedMessage = { ...travellingMessage, partition: 0 };

export const drained: Adapters.TapDrain = { messages: [observedMessage], caughtUp: true };
// @ts-expect-error — a drain says whether it caught up with the broker.
export const unsureDrain: Adapters.TapDrain = { messages: [observedMessage] };

export const tap: Adapters.BusTap = { open: async () => undefined, drain: async () => drained, close: async () => undefined };
// @ts-expect-error — a tap gives what it read when it is drained.
export const sealedTap: Adapters.BusTap = { open: async () => undefined, close: async () => undefined };

export const boundedTap: Adapters.TapOptions = { drainBoundMs: 500 };
// @ts-expect-error — the bound of a drain is a number of milliseconds.
export const spelledBound: Adapters.TapOptions = { drainBoundMs: '500ms' };

export const backlogs: readonly Adapters.BusBacklog[] = ['drained', 'pending', 'assigning', 'consuming', 'unknown'];
// @ts-expect-error — a bus tells what is left by one of its words.
export const countedBacklog: Adapters.BusBacklog = 3;

export const memoryBus: Adapters.BusClient = { subscribe: async () => undefined, publish: async () => undefined, backlog: async () => 'drained', tap: () => tap, close: async () => undefined };
// @ts-expect-error — a bus client publishes too.
export const listeningBus: Adapters.BusClient = { subscribe: async () => undefined, backlog: async () => 'drained', close: async () => undefined };
// @ts-expect-error — a bus client says whether messages are on their way, were it that it cannot tell.
export const silentBus: Adapters.BusClient = { subscribe: async () => undefined, publish: async () => undefined, close: async () => undefined };

export const prefixed: MessageBusDriverOptions = { topicPrefix: 'staging.shop' };
// @ts-expect-error — the prefix of the topics is a text.
export const numericPrefix: MessageBusDriverOptions = { topicPrefix: 3 };

export const settlings: readonly Settling[] = ['settled', 'late', 'unverified'];
// @ts-expect-error — a bus settled, was late, or could not tell.
export const unknownSettling: Settling = 'lost';

export const clock: SettleClock = { now: () => 0, wait: async () => undefined };
// @ts-expect-error — a clock lets the time pass.
export const stoppedClock: SettleClock = { now: () => 0 };

export const shapedByItsProducer: MessageFactory = (eventName, payload) => ({ type: eventName, payload });
// @ts-expect-error — a factory receives the name of the event first.
export const shapedByRank: MessageFactory = (rank: number) => ({ rank });

export const auditBus: Adapters.BusConfig = { url: 'kafka://localhost:9092', topicPrefix: 'shop', messageFactories: { orders: shapedByItsProducer } };
// @ts-expect-error — a bus is where its URL says.
export const busOfNowhere: Adapters.BusConfig = { topicPrefix: 'shop' };

export const publishedEvent: PublishMessage | undefined = back().withBus(auditBus).publishMessage;
// @ts-expect-error — publishing is awaited, so that what follows observes the message.
export const publishedInTheDark: PublishMessage = () => undefined;

const orderMessages = { shipped: pushMessage<OrderShipped>('orderShipped') };

export const orderShipped: MessageDeclaration<OrderShipped> = { subject: 'orderShipped', decode: (body) => body as OrderShipped };
// @ts-expect-error — a pushed message is declared by its subject.
export const messageWithoutSubject: MessageDeclaration<OrderShipped> = { decode: (body: unknown) => body as OrderShipped };

declare const messageGroup: MessageGroup<typeof orderMessages>;
export const pushedOrders: Promise<OrderShipped[]> = messageGroup.shipped.since({ at: 0 });
// @ts-expect-error — an undeclared message does not exist.
void messageGroup.cancelled;

export const liveChannel: PushChannelDeclaration<typeof orderMessages> = { name: 'push:orders', messages: orderMessages };
// @ts-expect-error — a push view declares its messages.
export const channelWithoutMessages: PushChannelDeclaration<typeof orderMessages> = { name: 'push:orders' };

export const pushedMessage: Adapters.PushedMessage = { subject: 'orderShipped', body: { orderId: 'A-1' } };
// @ts-expect-error — a pushed message is sorted by its subject.
export const unsortedMessage: Adapters.PushedMessage = { body: { orderId: 'A-1' } };

export const pushClient: Adapters.PushClient = { open: async (onMessage) => onMessage(pushedMessage), close: async () => undefined };
// @ts-expect-error — a push client opens its connection.
export const closedClient: Adapters.PushClient = { close: async () => undefined };

export const envelope: Adapters.FrameCodec = { read: () => pushedMessage, write: (subject, body) => ({ subject, body }) };
// @ts-expect-error — a codec writes the frames it knows how to read.
export const readingCodec: Adapters.FrameCodec = { read: () => pushedMessage };

export const conventions: readonly FrameConvention[] = [{ subjectField: 'event' }, { codec: envelope }, {}];
// @ts-expect-error — a subject is read from a field or by a codec, not both.
export const twoConventions: FrameConvention = { subjectField: 'event', codec: envelope };

export const transports: readonly PushTransport[] = ['websocket', 'sse', 'socket.io'];
// @ts-expect-error — the library opens three transports; a client of the project opens any other.
export const unknownTransport: PushTransport = 'mqtt';

export const optionsOfAStream: PushTransports['sse'] = { url: 'http://localhost/live' };
// @ts-expect-error — a transport is opened with its own options.
export const optionsOfAnotherTransport: PushTransports['socket.io'] = { url: 'http://localhost', subjectField: 'type' };

export const webSocket: WebSocketPush = { url: 'ws://localhost/live', protocols: ['bearer', 'token'] };
// @ts-expect-error — the protocols of a socket are a list, offered in order.
export const oneProtocol: WebSocketPush = { url: 'ws://localhost/live', protocols: 'bearer' };

export const eventStream: ServerSentEventsPush = { url: 'http://localhost/live', headers: { authorization: 'Bearer token' } };
// @ts-expect-error — a stream of events negotiates no protocol.
export const negotiatedStream: ServerSentEventsPush = { url: 'http://localhost/live', protocols: ['bearer'] };

export const socketIo: SocketIoPush = { url: 'http://localhost', auth: { token: 'token' } };
// @ts-expect-error — socket.io names its messages itself.
export const socketIoWithACodec: SocketIoPush = { url: 'http://localhost', codec: envelope };

export const handshakes: readonly SocketIoAuth[] = [{ token: 'token' }, () => ({ token: 'token' }), async () => ({ token: 'token' })];
// @ts-expect-error — what socket.io sends at its handshake is an object.
export const bareToken: SocketIoAuth = 'token';
