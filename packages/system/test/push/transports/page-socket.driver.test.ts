import { describe, expect, it } from 'vitest';
import type { Adapters } from '../../../src/adapters';
import { Drivers } from '../../../src/internal';

function interceptedSocket() {
  const listeners: ((frame: string) => void)[] = [];
  const handle: Adapters.WebSocketRouteHandle = {
    send: async () => undefined,
    onMessage: (listener) => {
      listeners.push(listener);
    },
  };
  return { handle, pageSends: (frame: string) => listeners.forEach((listener) => listener(frame)) };
}

describe('the push driver over a page socket, built from the public API', () => {
  it('collects what the page sends on its intercepted socket, for a tool other than the reference client', async () => {
    const { handle, pageSends } = interceptedSocket();
    const driver = Drivers.pageSocket(handle);
    await driver.watch();

    pageSends(JSON.stringify({ type: 'mute', order: 'order-1' }));

    expect(driver.collected()).toEqual([{ subject: 'mute', body: { order: 'order-1' } }]);
  });

  it('reads the subject where the page puts it', async () => {
    const { handle, pageSends } = interceptedSocket();
    const driver = Drivers.pageSocket(handle, { subjectField: 'event' });
    await driver.watch();

    pageSends(JSON.stringify({ event: 'ack', id: 3 }));

    expect(driver.collected()).toEqual([{ subject: 'ack', body: { id: 3 } }]);
  });
});
