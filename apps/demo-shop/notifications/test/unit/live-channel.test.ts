import { describe, expect, it } from 'vitest';

import { signToken } from '../../../shared/src/tokens.ts';
import {
  customerOfAuthorization,
  customerOfProtocols,
  LiveAudience,
  liveNewsOf,
  mutedFrame,
  mutedOrderOf,
  offeredProtocolsOf,
  serverSentEventOf,
  type LiveConnection,
} from '../../src/live-channel.ts';

const secret = 'test-secret';
const aliceToken = signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, secret);

function recordingConnection(): LiveConnection & { readonly frames: string[] } {
  const frames: string[] = [];
  return { frames, send: (frame) => frames.push(frame) };
}

describe('the protocols a client offers', () => {
  it('are read in order, without blanks', () => {
    expect(offeredProtocolsOf('bearer, abc.def ,')).toEqual(['bearer', 'abc.def']);
  });

  it('are none without the header', () => {
    expect(offeredProtocolsOf(undefined)).toEqual([]);
  });
});

describe('the customer a channel opens for', () => {
  it('is the subject of the customer token offered after bearer', () => {
    expect(customerOfProtocols(['bearer', aliceToken], secret)).toBe('alice@demo-shop.test');
  });

  it('is nobody without a token', () => {
    expect(customerOfProtocols(['bearer'], secret)).toBeUndefined();
    expect(customerOfProtocols([], secret)).toBeUndefined();
  });

  it('is nobody when the token is not offered after bearer', () => {
    expect(customerOfProtocols([aliceToken, 'bearer'], secret)).toBeUndefined();
  });

  it('is nobody for a token signed with another secret', () => {
    expect(customerOfProtocols(['bearer', signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, 'other')], secret)).toBeUndefined();
  });

  it('is nobody for a staff token: the channel only carries a customer’s parcels', () => {
    expect(customerOfProtocols(['bearer', signToken({ kind: 'support', sub: 'sam@staff.demo-shop.test' }, secret)], secret)).toBeUndefined();
  });
});

describe('the news a shipping event makes', () => {
  it('tells a shipped parcel with its tracking number, under the channel’s own name', () => {
    const event = { type: 'OrderShipped', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', trackingNumber: 'TRK-1' } };

    expect(liveNewsOf(JSON.stringify(event))).toEqual({
      customer: 'alice@demo-shop.test',
      orderId: 'o-1',
      frame: JSON.stringify({ type: 'orderShipped', orderId: 'o-1', trackingNumber: 'TRK-1' }),
    });
  });

  it('tells a delivered parcel', () => {
    const event = { type: 'OrderDelivered', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test' } };

    expect(liveNewsOf(JSON.stringify(event))).toEqual({
      customer: 'alice@demo-shop.test',
      orderId: 'o-1',
      frame: JSON.stringify({ type: 'orderDelivered', orderId: 'o-1' }),
    });
  });

  it('is none for an event that is not about a parcel', () => {
    const event = { type: 'OrderConfirmed', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue' } };

    expect(liveNewsOf(JSON.stringify(event))).toBeUndefined();
  });

  it('is none when the event names no customer, or a shipment has no tracking number', () => {
    expect(liveNewsOf(JSON.stringify({ type: 'OrderDelivered', payload: { orderId: 'o-1' } }))).toBeUndefined();
    expect(liveNewsOf(JSON.stringify({ type: 'OrderShipped', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test' } }))).toBeUndefined();
  });

  it('is none for a message that is not JSON', () => {
    expect(liveNewsOf('not json')).toBeUndefined();
  });
});

describe('the audience of the channel', () => {
  it('tells a customer on every channel they have open', () => {
    const audience = new LiveAudience();
    const firstTab = recordingConnection();
    const secondTab = recordingConnection();
    audience.join('alice@demo-shop.test', firstTab);
    audience.join('alice@demo-shop.test', secondTab);

    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'news' })).toBe(2);
    expect(firstTab.frames).toEqual(['news']);
    expect(secondTab.frames).toEqual(['news']);
  });

  it('tells no other customer', () => {
    const audience = new LiveAudience();
    const bob = recordingConnection();
    audience.join('bob@demo-shop.test', bob);

    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'news' })).toBe(0);
    expect(bob.frames).toEqual([]);
  });

  it('stops telling a channel once it left', () => {
    const audience = new LiveAudience();
    const tab = recordingConnection();
    const leave = audience.join('alice@demo-shop.test', tab);
    leave();

    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'news' })).toBe(0);
    expect(tab.frames).toEqual([]);
  });
});

describe('a mute a client asks for', () => {
  it('names the order whose news the client no longer wants', () => {
    expect(mutedOrderOf(JSON.stringify({ type: 'mute', orderId: 'o-1' }))).toBe('o-1');
  });

  it('is none for another request, a mute without order, or a frame that is not JSON', () => {
    expect(mutedOrderOf(JSON.stringify({ type: 'unmute', orderId: 'o-1' }))).toBeUndefined();
    expect(mutedOrderOf(JSON.stringify({ type: 'mute' }))).toBeUndefined();
    expect(mutedOrderOf('mute o-1')).toBeUndefined();
  });

  it('is answered under the channel’s own name, with its order', () => {
    expect(JSON.parse(mutedFrame('o-1'))).toEqual({ type: 'muted', orderId: 'o-1' });
  });
});

describe('a muted order', () => {
  it('is no longer told on the channel that muted it', () => {
    const audience = new LiveAudience();
    const tab = recordingConnection();
    audience.join('alice@demo-shop.test', tab);
    audience.mute(tab, 'o-1');

    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'news' })).toBe(0);
    expect(tab.frames).toEqual([]);
  });

  it('is still told on the customer’s other tabs, and the muting tab still hears the other orders', () => {
    const audience = new LiveAudience();
    const mutingTab = recordingConnection();
    const otherTab = recordingConnection();
    audience.join('alice@demo-shop.test', mutingTab);
    audience.join('alice@demo-shop.test', otherTab);
    audience.mute(mutingTab, 'o-1');

    audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'news of o-1' });
    audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-2', frame: 'news of o-2' });

    expect(mutingTab.frames).toEqual(['news of o-2']);
    expect(otherTab.frames).toEqual(['news of o-1', 'news of o-2']);
  });
});

describe('the customer an event stream opens for', () => {
  it('is the subject of the customer token given as bearer', () => {
    expect(customerOfAuthorization(`Bearer ${aliceToken}`, secret)).toBe('alice@demo-shop.test');
  });

  it('is nobody without a bearer token, or with a staff one', () => {
    expect(customerOfAuthorization(undefined, secret)).toBeUndefined();
    expect(customerOfAuthorization(aliceToken, secret)).toBeUndefined();
    expect(customerOfAuthorization(`Bearer ${signToken({ kind: 'support', sub: 'sam@staff.demo-shop.test' }, secret)}`, secret)).toBeUndefined();
  });
});

describe('a frame told as a Server-Sent Event', () => {
  it('is named by its type, the rest of the frame its data', () => {
    expect(serverSentEventOf(JSON.stringify({ type: 'orderShipped', orderId: 'o-1', trackingNumber: 'TRK-1' }))).toBe(
      'event: orderShipped\ndata: {"orderId":"o-1","trackingNumber":"TRK-1"}\n\n',
    );
  });
});
