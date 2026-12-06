import { describe, expect, it } from 'vitest';
import { FeatureDomains } from '../../../src/analysis/sources/feature-domains';

describe('the domain of a scenario is the first folder under features/', () => {
  it('takes the first folder, the ones under it being only how a domain is arranged', () => {
    const domains = new FeatureDomains(['features/a/x.feature', 'features/a/sub/y.feature', 'features/b/z.feature'], 'shop');

    expect(domains.of('features/a/x.feature')).toBe('a');
    expect(domains.of('features/a/sub/y.feature')).toBe('a');
    expect(domains.of('features/b/z.feature')).toBe('b');
    expect(domains.folders()).toEqual(['a', 'b']);
    expect(domains.flat).toBe(false);
  });

  it('puts a flat features/ in one domain, named after the project', () => {
    const domains = new FeatureDomains(['features/cancel-order.feature', 'features/place-order.feature'], 'orders');

    expect(domains.of('features/cancel-order.feature')).toBe('orders');
    expect(domains.folders()).toEqual([]);
    expect(domains.flat).toBe(true);
  });

  it('puts the features at the root of features/, beside folders, in the domain named after the project', () => {
    const domains = new FeatureDomains(['features/a/x.feature', 'features/loose.feature'], 'shop');

    expect(domains.of('features/loose.feature')).toBe('shop');
    expect(domains.of('features/a/x.feature')).toBe('a');
    expect(domains.flat).toBe(false);
  });

  it('reads features/ wherever the analysis root puts it', () => {
    const domains = new FeatureDomains(['test/integration/features/shipping/x.feature'], 'orders');

    expect(domains.of('test/integration/features/shipping/x.feature')).toBe('shipping');
  });

  it('takes the folder holding every feature when none is named features/', () => {
    const domains = new FeatureDomains(['specs/notifications/x.feature', 'specs/products/y.feature'], 'shop');

    expect(domains.of('specs/notifications/x.feature')).toBe('notifications');
    expect(domains.folders()).toEqual(['notifications', 'products']);
  });

  it('names the single domain without the scope of the package', () => {
    expect(new FeatureDomains(['features/x.feature'], '@acme/orders').of('features/x.feature')).toBe('orders');
  });
});
