import { describe, expect, it } from 'vitest';
import { hubTakes } from '../../../src/workspace/sharing/hub-descriptor';

describe('what a repository of results may take', () => {
  const marketplace = { kind: 'application' as const, name: 'Marketplace' };

  it('an empty one, or the same application', () => {
    expect(hubTakes(undefined, marketplace, [])).toBe(true);
    expect(hubTakes(marketplace, marketplace, [])).toBe(true);
  });

  it("a lone project's, for the application that project joins", () => {
    expect(hubTakes({ kind: 'project', name: 'customers', id: 'customers' }, marketplace, ['customers', 'marketplace-api'])).toBe(true);
    expect(hubTakes({ kind: 'project', name: 'billing', id: 'billing' }, marketplace, ['customers'])).toBe(false);
  });

  it('never another application, nor a repository that holds something else', () => {
    expect(hubTakes({ kind: 'application', name: 'Billing' }, marketplace, [])).toBe(false);
    expect(hubTakes('unreadable', marketplace, [])).toBe(false);
  });
});
