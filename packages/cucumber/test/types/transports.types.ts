import type { PublishMessage } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type {
  HttpResponseHeaders,
  MessageDelivery,
  Infra,
  MessageAddress,
  MessageFactory,
  MessageHeaders,
} from '../../src/index';
import type { Same } from './same';

/** Compiled, never run: what an infra written by a project, without the builder of the library, plugs in. */
const send: Adapters.SendRequest = async (request) => {
  const address: string = `${request.method} ${request.path}?${request.query ?? ''}`;
  const authorization: string | undefined = request.headers['Authorization'];
  return { status: 200, headers: { location: address }, body: authorization };
};
export const requestIsTheOneSent: Same<Parameters<Adapters.SendRequest>, [request: Adapters.OutgoingHttpRequest]> = true;
// @ts-expect-error — a request has a path.
export const requestWithoutPath: Adapters.OutgoingHttpRequest = { method: 'GET', headers: {} };
declare const request: Adapters.OutgoingHttpRequest;
// @ts-expect-error — the body is whatever the use case gave, read once checked.
export const bodyOfTheRequest: string = request.body;

export const responseHeaders: HttpResponseHeaders = { 'set-cookie': ['session=s-1', 'cart=c-1'], 'content-type': 'application/json', location: '/orders/o-1', etag: '"1"', 'x-request-id': 'r-1' };
// @ts-expect-error — the cookies set are a list.
export const oneCookie: HttpResponseHeaders = { 'set-cookie': 'session=s-1' };
// @ts-expect-error — a header is a text.
export const numericLength: HttpResponseHeaders = { 'content-length': 12 };

const publish: PublishMessage = async ({ topic, body, key, headers }) => {
  const written: string = `${topic} ${key ?? ''} ${headers['traceparent'] ?? ''}`;
  void [written, body];
};
type Published = Parameters<NonNullable<Infra['publishMessage']>>[0];
export const messageIsTheOnePublished: Same<Parameters<PublishMessage>, [outgoing: Published]> = true;
// @ts-expect-error — publishing is awaited: the step ends once the message is out.
export const publishedWithoutWaiting: PublishMessage = () => undefined;
// @ts-expect-error — a message goes to a topic.
export const messageWithoutTopic: Published = { body: {}, headers: {} };
// @ts-expect-error — a header of a message is a text.
export const numericMessageHeader: MessageHeaders = { attempt: 1 };

const envelope: MessageFactory = (messageName, payload) => ({ type: messageName.toUpperCase(), payload });
// @ts-expect-error — a factory is given the name of the event, then its payload.
export const factoryOfANumber: MessageFactory = (eventName: number) => eventName;

export const address: MessageAddress = { name: 'OrderCancelled', topic: 'orders', factory: 'envelope', key: 'o-1' };
// @ts-expect-error — an address says its topic.
export const addressWithoutTopic: MessageAddress = { name: 'OrderCancelled' };
declare const incoming: MessageDelivery;
void incoming.deliver(address, { orderId: 'o-1' });
// @ts-expect-error — an event is delivered with its payload.
void incoming.deliver(address);

export const infra: Infra = { activate: () => undefined, sendRequest: send, baseUrl: 'http://localhost:3000', publishMessage: publish, messageFactories: { envelope }, eventChannel: 'WebSocket' };
export const infraOfAnAddress: Infra = { activate: () => undefined, sendRequest: { baseUrl: 'http://localhost:3000' } };
// @ts-expect-error — a transport is a function that sends, or the address the library sends to.
export const transportByName: Infra = { activate: () => undefined, sendRequest: 'fetch' };
// @ts-expect-error — an infra registers its drivers when it is activated.
export const infraNeverActivated: Infra = { baseUrl: 'http://localhost:3000' };
