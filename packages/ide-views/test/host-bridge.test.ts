// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { hostBridge } from '../src/host-bridge';

afterEach(() => {
  delete window.ideBridge;
});

describe('a page opened by an IDE that installed no bridge', () => {
  it('says what its host left out, rather than fail at its first message', () => {
    delete window.ideBridge;

    expect(() => hostBridge()).toThrow('bridgeScript');
  });
});
