import { describe, expect, it } from 'vitest';
import { mountVariables } from '../../../../src/entry-points/cli/run/mount-variables';

describe('the variables a mount point hands the application', () => {
  it('joins the mock server as the application reaches it and the mount point’s path', () => {
    expect(
      mountVariables({
        seenByApp: 'http://partners:8080/',
        mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' }, inventory: { at: '/inventory' } },
      }),
    ).toEqual({ values: { CATALOG_URL: 'http://partners:8080/catalog' }, problems: [] });
  });

  it('takes a mock server of its own as the application reaches it, or as written when the application reaches it the same', () => {
    expect(
      mountVariables({
        mountPoints: {
          payments: { at: 'http://localhost:9092/payments', seenByApp: 'http://partners-payments:8080', overrides: 'PAYMENTS_URL' },
          carrier: { at: 'http://localhost:9093', overrides: 'CARRIER_URL' },
        },
      }).values,
    ).toEqual({ PAYMENTS_URL: 'http://partners-payments:8080/payments', CARRIER_URL: 'http://localhost:9093' });
  });
});
