import { describe, expect, it } from 'vitest';
import { projectHue, projectMonogram } from '../../../../src/report/ui/components/project-mark';

describe('the mark of a project', () => {
  it('reads the first letters of its first and last words', () => {
    expect(projectMonogram('orders-api')).toBe('OA');
    expect(projectMonogram('shop-web-frontend')).toBe('SF');
  });

  it('leaves a package scope out', () => {
    expect(projectMonogram('@demo-shop/orders')).toBe('OR');
  });

  it('takes the first two letters of a name of one word', () => {
    expect(projectMonogram('storefront')).toBe('ST');
  });

  it('keeps one hue for one path, and tells two clones of one name apart', () => {
    expect(projectHue('/work/back')).toBe(projectHue('/work/back'));
    expect(projectHue('/work/back')).not.toBe(projectHue('/other/back'));
    expect(projectHue('/work/back')).toBeGreaterThanOrEqual(0);
    expect(projectHue('/work/back')).toBeLessThan(360);
  });
});
