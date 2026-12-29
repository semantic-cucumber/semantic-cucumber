import { describe, expect, it, vi } from 'vitest';
import { resolveTransports } from '../../../src/runtime/systems/transports';
import type { Send } from '../../../src/runtime/systems/http-client';
import type { Publish } from '../../../src/runtime/systems/event-transport';

describe('resolveTransports', () => {
  it('maps a sendRequest function to an http { send }', () => {
    const send: Send = vi.fn();
    const { http } = resolveTransports({ sendRequest: send });
    expect(http).toEqual({ send });
  });

  it('maps the sendRequest { baseUrl } shorthand to an http { baseUrl }', () => {
    const { http } = resolveTransports({ sendRequest: { baseUrl: 'http://api' } });
    expect(http).toEqual({ baseUrl: 'http://api' });
  });

  // The address given next to a custom send is what the measure of the routes called needs.
  it('keeps the address of the application next to a custom send', () => {
    const send: Send = vi.fn();
    const { http } = resolveTransports({ sendRequest: send, baseUrl: 'http://api' });
    expect(http).toEqual({ send, baseUrl: 'http://api' });
  });

  it('maps publishMessage to an events { publish }, with no factory when the channel declares none', () => {
    const publish: Publish = vi.fn();
    const { events } = resolveTransports({ publishMessage: publish });
    expect(events).toEqual({ publish, messageFactories: {} });
  });

  it('keeps the events channel and the factories the transport declares', () => {
    const publish: Publish = vi.fn();
    const relay = (eventName: string, payload: unknown) => ({ type: eventName, payload });
    const { events } = resolveTransports({ publishMessage: publish, eventChannel: 'WebSocket', messageFactories: { relay } });
    expect(events).toEqual({ publish, channel: 'WebSocket', messageFactories: { relay } });
  });

  it('wires nothing without infra', () => {
    expect(resolveTransports(undefined)).toEqual({});
  });
});

describe('resolveTransports, with buses the project named', () => {
  const relay = (eventName: string, payload: unknown) => ({ type: eventName, payload });

  it('keeps each named bus with its factories, a default bus or not', () => {
    const publish: Publish = vi.fn();
    const { events } = resolveTransports({ namedBuses: { audit: { publishMessage: publish, messageFactories: { relay } } } });

    expect(events).toEqual({ messageFactories: {}, namedBuses: { audit: { publish, messageFactories: { relay } } } });
  });

  it('wires no events for a project that named no bus and has no default one', () => {
    expect(resolveTransports({ namedBuses: {} })).toEqual({});
  });
});
