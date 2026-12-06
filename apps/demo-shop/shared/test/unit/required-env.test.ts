import { afterEach, describe, expect, it } from 'vitest';

import { requiredEnv } from '../../src/required-env.ts';

describe('reading a required environment variable', () => {
  afterEach(() => {
    delete process.env['DEMO_SHOP_TEST_VARIABLE'];
  });

  it('returns its value when it is set', () => {
    process.env['DEMO_SHOP_TEST_VARIABLE'] = 'value';

    expect(requiredEnv('DEMO_SHOP_TEST_VARIABLE')).toBe('value');
  });

  it('fails loudly, naming the variable, when it is missing', () => {
    expect(() => requiredEnv('DEMO_SHOP_TEST_VARIABLE')).toThrow('DEMO_SHOP_TEST_VARIABLE');
  });
});
