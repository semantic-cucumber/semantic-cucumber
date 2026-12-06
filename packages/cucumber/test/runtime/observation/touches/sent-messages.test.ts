import { describe, expect, it } from 'vitest';

import { SentMessageRecorder, sentIdOf } from '../../../../src/runtime/observation/touches/sent-messages';

describe('what a step sent to the service', () => {
  it('is named by its push subject, or by the type a bus payload carries, written as an object or as JSON', () => {
    expect(sentIdOf({ kind: 'push', subject: 'mute', body: {} })).toBe('mute');
    expect(sentIdOf({ kind: 'bus', topic: 'orders', payload: { type: 'OrderCancelled', orderId: 'o-1' } })).toBe('OrderCancelled');
    expect(sentIdOf({ kind: 'bus', topic: 'orders', payload: '{"type":"OrderCancelled"}' })).toBe('OrderCancelled');
  });

  it('is not named when a bus payload carries no type at its root: no id is guessed', () => {
    expect(sentIdOf({ kind: 'bus', topic: 'orders', payload: { payload: { type: 'OrderCancelled' } } })).toBeUndefined();
    expect(sentIdOf({ kind: 'bus', topic: 'orders', payload: 'not json' })).toBeUndefined();
  });

  it('is kept with the step that sent it, once per id, kind and step, until the scenario hands it over', () => {
    const recorder = new SentMessageRecorder();

    recorder.during('Context');
    recorder.accept({ kind: 'push', subject: 'mute', body: { orderId: 'o-1' } });
    recorder.accept({ kind: 'push', subject: 'mute', body: { orderId: 'o-1' } });
    recorder.during('Action');
    recorder.accept({ kind: 'bus', topic: 'orders', payload: { type: 'OrderCancelled' } });
    recorder.accept({ kind: 'bus', topic: 'orders', payload: { untyped: true } });

    expect(recorder.take()).toEqual([
      { id: 'mute', kind: 'push', step: 'given', payload: '{"orderId":"o-1"}' },
      { id: 'OrderCancelled', kind: 'bus', step: 'when', payload: '{"type":"OrderCancelled"}' },
    ]);
    expect(recorder.take()).toEqual([]);
  });

  // An arrow's proof compares what the receiver was sent with what its emitter publishes.
  it('keeps what each send carried, as JSON or as the text it was, each different payload once', () => {
    const recorder = new SentMessageRecorder();

    recorder.during('Context');
    recorder.accept({ kind: 'push', subject: 'mute', body: { orderId: 'o-2' } });
    recorder.accept({ kind: 'push', subject: 'mute', body: { orderId: 'o-3' } });
    recorder.accept({ kind: 'bus', topic: 'orders', payload: '{"type":"OrderCancelled"}' });
    recorder.accept({ kind: 'push', subject: 'ping', body: undefined });

    expect(recorder.take()).toEqual([
      { id: 'mute', kind: 'push', step: 'given', payload: '{"orderId":"o-2"}' },
      { id: 'mute', kind: 'push', step: 'given', payload: '{"orderId":"o-3"}' },
      { id: 'OrderCancelled', kind: 'bus', step: 'given', payload: '{"type":"OrderCancelled"}' },
      { id: 'ping', kind: 'push', step: 'given' },
    ]);
  });
});
