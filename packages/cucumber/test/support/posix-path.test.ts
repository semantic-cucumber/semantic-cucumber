import { describe, expect, it } from 'vitest';
import { posixPath } from '../../src/support/posix-path';

describe('posixPath', () => {
  it('writes a Windows relative path with /, so a model written there matches one written on macOS', () => {
    expect(posixPath('features\\ordering\\checkout\\orders.feature', '\\')).toBe('features/ordering/checkout/orders.feature');
  });

  it('leaves a POSIX path as it is, a backslash in a name included', () => {
    expect(posixPath('features/odd\\name.feature', '/')).toBe('features/odd\\name.feature');
  });
});
