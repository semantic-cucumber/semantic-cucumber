// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { hostBridge } from '../src/host-bridge';
import { VSCODE_BRIDGE_SCRIPT } from '../src/vscode-bridge-script';

function bridgeOverEditor(state: unknown = undefined) {
  const api = { postMessage: vi.fn(), getState: vi.fn(() => state), setState: vi.fn() };
  vi.stubGlobal('acquireVsCodeApi', () => api);
  new Function(VSCODE_BRIDGE_SCRIPT)();
  return { api, bridge: hostBridge<unknown, unknown, unknown>() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the bridge VS Code installs between a page and itself', () => {
  it('sends a message of the page to the editor', () => {
    const { api, bridge } = bridgeOverEditor();

    bridge.post({ type: 'query', query: 'order' });

    expect(api.postMessage).toHaveBeenCalledWith({ type: 'query', query: 'order' });
  });

  it('hands the page each message the editor sends', () => {
    const { bridge } = bridgeOverEditor();
    const received: unknown[] = [];

    bridge.onMessage((message) => received.push(message));
    window.dispatchEvent(new MessageEvent('message', { data: { view: 'sequence' } }));

    expect(received).toEqual([{ view: 'sequence' }]);
  });

  it('gives back the state the page kept before the editor hid it', () => {
    const { bridge } = bridgeOverEditor({ view: 'sequence' });

    expect(bridge.restore()).toEqual({ view: 'sequence' });
  });

  it('gives back no state to a page shown for the first time', () => {
    const { bridge } = bridgeOverEditor(null);

    expect(bridge.restore()).toBeUndefined();
  });

  it('keeps the state of the page in the editor', () => {
    const { api, bridge } = bridgeOverEditor();

    bridge.remember({ query: 'order', open: [] });

    expect(api.setState).toHaveBeenCalledWith({ query: 'order', open: [] });
  });

  it('asks the editor for its API once, a second request throwing in VS Code', () => {
    const acquire = vi.fn(() => ({ postMessage: vi.fn(), getState: vi.fn(), setState: vi.fn() }));
    vi.stubGlobal('acquireVsCodeApi', acquire);
    new Function(VSCODE_BRIDGE_SCRIPT)();

    const bridge = hostBridge<unknown, unknown, unknown>();
    bridge.post({ type: 'ready' });
    bridge.remember({});

    expect(acquire).toHaveBeenCalledOnce();
  });
});
