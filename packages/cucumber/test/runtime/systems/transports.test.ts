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

  it('maps publishEvent to an events { publish }, with no factory when the channel declares none', () => {
    const publish: Publish = vi.fn();
    const { events } = resolveTransports({ publishEvent: publish });
    expect(events).toEqual({ publish, messageFactories: {} });
  });

  it('keeps the events channel and the factories the transport declares', () => {
    const publish: Publish = vi.fn();
    const relay = (eventName: string, payload: unknown) => ({ type: eventName, payload });
    const { events } = resolveTransports({ publishEvent: publish, eventChannel: 'WebSocket', messageFactories: { relay } });
    expect(events).toEqual({ publish, channel: 'WebSocket', messageFactories: { relay } });
  });

  it('wires nothing without infra', () => {
    expect(resolveTransports(undefined)).toEqual({});
  });
});
