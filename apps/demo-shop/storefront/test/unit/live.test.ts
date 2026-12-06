import { describe, expect, it } from 'vitest';
import { LiveChannel, liveProtocolsOf, parcelNewsOf, parcelNewsText, type LiveSocket, type ParcelNews } from '../../common/src/live';

describe('news of a parcel pushed on the live channel', () => {
  it('reads a shipped parcel with its tracking number', () => {
    expect(parcelNewsOf('{"type":"orderShipped","orderId":"o-1","trackingNumber":"TRK-9"}')).toEqual({
      kind: 'shipped',
      orderId: 'o-1',
      trackingNumber: 'TRK-9',
    });
  });

  it('reads a delivered parcel', () => {
    expect(parcelNewsOf('{"type":"orderDelivered","orderId":"o-1"}')).toEqual({ kind: 'delivered', orderId: 'o-1' });
  });

  it('ignores what it does not know, or cannot read', () => {
    expect(parcelNewsOf('{"type":"somethingElse","orderId":"o-1"}')).toBeNull();
    expect(parcelNewsOf('{"type":"orderShipped","orderId":"o-1"}')).toBeNull();
    expect(parcelNewsOf('not json')).toBeNull();
    expect(parcelNewsOf(42)).toBeNull();
  });

  it('says what happened to which order', () => {
    expect(parcelNewsText({ kind: 'shipped', orderId: 'o-1', trackingNumber: 'TRK-9' })).toBe('Order o-1 has shipped (tracking TRK-9)');
    expect(parcelNewsText({ kind: 'delivered', orderId: 'o-1' })).toBe('Order o-1 has been delivered');
  });
});

class FakeSocket implements LiveSocket {
  closed = false;
  readyState = 0;
  readonly sent: string[] = [];
  private listener?: (event: { readonly data: unknown }) => void;
  private readonly openListeners: (() => void)[] = [];

  constructor(readonly token: string) {}

  addEventListener(type: 'message' | 'open', listener: ((event: { readonly data: unknown }) => void) | (() => void)): void {
    if (type === 'open') this.openListeners.push(listener as () => void);
    else this.listener = listener as (event: { readonly data: unknown }) => void;
  }

  send(data: string): void {
    if (this.readyState !== 1) throw new Error('InvalidStateError: still connecting');
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.readyState = 1;
    this.openListeners.forEach((listener) => listener());
  }

  push(data: string): void {
    this.listener?.({ data });
  }
}

function channelUnderTest() {
  const sockets: FakeSocket[] = [];
  const heard: ParcelNews[] = [];
  const channel = new LiveChannel(
    (token) => {
      const socket = new FakeSocket(token);
      sockets.push(socket);
      return socket;
    },
    (news) => heard.push(news),
  );
  return { channel, sockets, heard };
}

describe('the live channel of the customer signed in', () => {
  it('offers the customer token after bearer, a browser socket taking no header', () => {
    expect(liveProtocolsOf('abc.def.ghi')).toEqual(['bearer', 'abc.def.ghi']);
  });

  it('opens once for the same customer, however many pages ask', () => {
    const { channel, sockets } = channelUnderTest();
    channel.connect('alice-token');
    channel.connect('alice-token');

    expect(sockets.map((socket) => socket.token)).toEqual(['alice-token']);
  });

  it('closes the channel of the customer before when another signs in', () => {
    const { channel, sockets } = channelUnderTest();
    channel.connect('alice-token');
    channel.connect('bob-token');

    expect(sockets.map((socket) => [socket.token, socket.closed])).toEqual([
      ['alice-token', true],
      ['bob-token', false],
    ]);
  });

  it('opens nothing for a visitor, and closes what was open', () => {
    const { channel, sockets } = channelUnderTest();
    channel.connect(null);
    channel.connect('alice-token');
    channel.connect(null);

    expect(sockets.map((socket) => [socket.token, socket.closed])).toEqual([['alice-token', true]]);
  });

  it('hands over the news it reads, and nothing else', () => {
    const { channel, sockets, heard } = channelUnderTest();
    channel.connect('alice-token');
    sockets[0]!.push('{"type":"orderDelivered","orderId":"o-1"}');
    sockets[0]!.push('not json');

    expect(heard).toEqual([{ kind: 'delivered', orderId: 'o-1' }]);
  });

  it('asks notifications to stop telling about an order, once its socket is open', () => {
    const { channel, sockets } = channelUnderTest();
    channel.connect('alice-token');
    channel.mute('o-1');
    const beforeOpen = [...sockets[0]!.sent];
    sockets[0]!.open();

    expect(beforeOpen).toEqual([]);
    expect(sockets[0]!.sent.map((frame) => JSON.parse(frame))).toEqual([{ type: 'mute', orderId: 'o-1' }]);
  });

  it('sends at once on a socket already open', () => {
    const { channel, sockets } = channelUnderTest();
    channel.connect('alice-token');
    sockets[0]!.open();
    channel.mute('o-1');

    expect(sockets[0]!.sent.map((frame) => JSON.parse(frame))).toEqual([{ type: 'mute', orderId: 'o-1' }]);
  });

  it('hears no more news of an order muted, those of the others still', () => {
    const { channel, sockets, heard } = channelUnderTest();
    channel.connect('alice-token');
    sockets[0]!.open();
    channel.mute('o-1');
    sockets[0]!.push('{"type":"orderDelivered","orderId":"o-1"}');
    sockets[0]!.push('{"type":"orderDelivered","orderId":"o-2"}');

    expect(heard).toEqual([{ kind: 'delivered', orderId: 'o-2' }]);
    expect(channel.isMuted('o-1')).toBe(true);
  });

  it('mutes nothing for a visitor: there is no channel', () => {
    const { channel, sockets } = channelUnderTest();
    channel.mute('o-1');

    expect(sockets).toEqual([]);
  });
});
