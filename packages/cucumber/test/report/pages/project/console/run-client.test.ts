import { describe, expect, it } from 'vitest';
import type { ConsoleEvent } from '../../../../../src/report/pages/project/console/run-console-state';
import { followRun, requestRun } from '../../../../../src/report/pages/project/console/run-client';
import type { RunStream } from '../../../../../src/report/pages/project/console/run-stream';

class FakeStream implements RunStream {
  readyState = 1;
  closed = false;
  onmessage: ((event: { readonly data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onrefusal: (() => void) | null = null;
  private readonly listeners = new Map<string, (event: { readonly data: string }) => void>();

  addEventListener(name: string, listener: (event: { readonly data: string }) => void): void {
    this.listeners.set(name, listener);
  }

  close(): void {
    this.closed = true;
  }

  says(name: string, data: string): void {
    if (name === 'message') this.onmessage?.({ data });
    else this.listeners.get(name)?.({ data });
  }
}

describe('starting a run from its project’s page', () => {
  it('follows the run once the server took the request', async () => {
    const steps: string[] = [];

    await requestRun('/run', { post: async () => (steps.push('posted'), new Response(null, { status: 202 })), follow: () => steps.push('followed'), notStarted: (because) => steps.push(because) });

    expect(steps).toEqual(['posted', 'followed']);
  });

  it.each([
    ['follows the run already going on', 409, ['followed']],
    ['follows nothing when the server refuses the run', 401, ['refused']],
  ])('%s', async (_, status, expected) => {
    const steps: string[] = [];

    await requestRun('/run', { post: async () => new Response(null, { status }), follow: () => steps.push('followed'), notStarted: (because) => steps.push(because) });

    expect(steps).toEqual(expected);
  });

  it('says the server is unreachable, and follows nothing, when the request fails', async () => {
    const steps: string[] = [];

    await requestRun('/run', { post: () => Promise.reject(new TypeError('Failed to fetch')), follow: () => steps.push('followed'), notStarted: (because) => steps.push(because) });

    expect(steps).toEqual(['unreachable']);
  });
});

describe('following a run’s stream', () => {
  const followed = () => {
    const stream = new FakeStream();
    const events: ConsoleEvent[] = [];
    followRun('/run-stream', (event) => events.push(event), () => true, () => stream);
    return { stream, events };
  };

  it('hands each message to the console', () => {
    const { stream, events } = followed();

    stream.says('message', '{"line":"Scenario: Pay"}');

    expect(events).toEqual([{ kind: 'message', message: { line: 'Scenario: Pay' } }]);
  });

  it('skips a message that is not JSON instead of breaking the page', () => {
    const { stream, events } = followed();

    expect(() => stream.says('message', 'not json')).not.toThrow();
    expect(events).toEqual([]);
  });

  it('ends the run on its last word, and closes the stream', () => {
    const { stream, events } = followed();

    stream.says('done', '{"success":true}');

    expect(events).toEqual([{ kind: 'done', done: { success: true } }]);
    expect(stream.closed).toBe(true);
  });

  it('leaves the console, saying nothing of the run, when the page may not follow it', () => {
    const { stream, events } = followed();

    stream.onrefusal?.();

    expect(events).toEqual([{ kind: 'leave' }]);
  });

  it('ends the run when the stream drops without its last word', () => {
    const { stream, events } = followed();

    stream.readyState = 2;
    stream.onerror?.();

    expect(events).toEqual([{ kind: 'done', done: {} }]);
  });
});
