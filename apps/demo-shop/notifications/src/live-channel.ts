import { verifyToken } from '../../shared/src/tokens.ts';

export const LIVE_PATH = '/live';

/** The same news as Server-Sent Events, for a client that only listens: the token in an Authorization header. */
export const LIVE_EVENTS_PATH = '/live/events';

/** The same channel over socket.io, at its default path, a news an event of its own name: the token as bearer. */
export const LIVE_SOCKET_IO_PATH = '/socket.io';

// A browser cannot set a header on a WebSocket: the token travels as the second offered protocol, after this one,
// which the server echoes back. The URL stays free of it, and so do access logs.
export const BEARER_PROTOCOL = 'bearer';

/** The protocols a client offers, as the `Sec-WebSocket-Protocol` header lists them. */
export function offeredProtocolsOf(header: string | undefined): string[] {
  if (header === undefined) return [];
  return header
    .split(',')
    .map((protocol) => protocol.trim())
    .filter((protocol) => protocol !== '');
}

/** The customer the channel opens for, or undefined when the protocols carry no valid customer token. */
export function customerOfProtocols(offered: readonly string[], secret: string): string | undefined {
  const [scheme, token] = offered;
  if (scheme !== BEARER_PROTOCOL || token === undefined) return undefined;
  return customerOfToken(token, secret);
}

/** The customer the event stream opens for, or undefined without a valid customer token as bearer. */
export function customerOfAuthorization(header: string | undefined, secret: string): string | undefined {
  const token = /^Bearer (.+)$/i.exec(header ?? '')?.[1];
  return token === undefined ? undefined : customerOfToken(token, secret);
}

function customerOfToken(token: string, secret: string): string | undefined {
  const claims = verifyToken(token, secret);
  return claims?.kind === 'customer' ? claims.sub : undefined;
}

/** A frame of the channel as a named event: its type names it, the rest of it is the data. */
export function namedEventOf(frame: string): { readonly name: string; readonly data: Record<string, unknown> } {
  const { type, ...data } = JSON.parse(frame) as { type: string };
  return { name: type, data };
}

/** A frame of the channel as a Server-Sent Event. */
export function serverSentEventOf(frame: string): string {
  const { name, data } = namedEventOf(frame);
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** What the channel tells one customer: the frame names the news by the channel's own words, not shipping's. */
export interface LiveNews {
  readonly customer: string;
  readonly orderId: string;
  readonly frame: string;
}

export function liveNewsOf(message: string): LiveNews | undefined {
  const event = parseOrUndefined(message);
  if (typeof event !== 'object' || event === null) return undefined;
  const { type, payload } = event as { type?: unknown; payload?: Record<string, unknown> };
  if (payload === undefined || typeof payload['customer'] !== 'string' || typeof payload['orderId'] !== 'string') return undefined;
  const { customer, orderId, trackingNumber } = payload;

  if (type === 'OrderShipped' && typeof trackingNumber === 'string') {
    return { customer, orderId, frame: JSON.stringify({ type: 'orderShipped', orderId, trackingNumber }) };
  }
  if (type === 'OrderDelivered') return { customer, orderId, frame: JSON.stringify({ type: 'orderDelivered', orderId }) };
  return undefined;
}

/** The order a client no longer wants to hear about, when its frame asks for that. */
export function mutedOrderOf(frame: string): string | undefined {
  const request = parseOrUndefined(frame);
  if (typeof request !== 'object' || request === null || (request as { type?: unknown }).type !== 'mute') return undefined;
  return orderIdOf(request);
}

/** The order a request names, when it names one. */
export function orderIdOf(request: unknown): string | undefined {
  const orderId = typeof request === 'object' && request !== null ? (request as { orderId?: unknown }).orderId : undefined;
  return typeof orderId === 'string' ? orderId : undefined;
}

/** The answer to a mute: the client knows from then on that no news of the order reaches it. */
export function mutedFrame(orderId: string): string {
  return JSON.stringify({ type: 'muted', orderId });
}

export interface LiveConnection {
  send(frame: string): void;
}

/** The open channels, by customer: a customer may have several tabs open, and hears only their own parcels. */
export class LiveAudience {
  private readonly connectionsByCustomer = new Map<string, Set<LiveConnection>>();
  private readonly mutedOrdersByConnection = new WeakMap<LiveConnection, Set<string>>();

  /** Adds the connection; the function returned takes it out again. */
  join(customer: string, connection: LiveConnection): () => void {
    const connections = this.connectionsByCustomer.get(customer) ?? new Set<LiveConnection>();
    connections.add(connection);
    this.connectionsByCustomer.set(customer, connections);
    return () => this.leave(customer, connection);
  }

  /** The channel hears no more news of the order; the customer's other tabs still do. */
  mute(connection: LiveConnection, orderId: string): void {
    const muted = this.mutedOrdersByConnection.get(connection) ?? new Set<string>();
    muted.add(orderId);
    this.mutedOrdersByConnection.set(connection, muted);
  }

  /** Sends the news to every channel its customer has open and has not muted it on; the number of channels told. */
  tell(news: LiveNews): number {
    const connections = [...(this.connectionsByCustomer.get(news.customer) ?? [])].filter(
      (connection) => !this.mutedOrdersByConnection.get(connection)?.has(news.orderId),
    );
    connections.forEach((connection) => connection.send(news.frame));
    return connections.length;
  }

  private leave(customer: string, connection: LiveConnection): void {
    const connections = this.connectionsByCustomer.get(customer);
    connections?.delete(connection);
    if (connections?.size === 0) this.connectionsByCustomer.delete(customer);
  }
}

function parseOrUndefined(message: string): unknown {
  try {
    return JSON.parse(message);
  } catch {
    return undefined;
  }
}
