import { CATALOGS } from '../../../src/i18n';
import { describe, expect, it } from 'vitest';
import type { HubRefusal } from '../../../src/workspace/sharing/hub-refused';
import { hubTargetOf, refusalKey } from '../../../src/workspace/sharing/hub-target';

const url = 'git@gitlab.com:team/shop-semantic.git';

describe('what publishing a project sends', () => {
  it("sends its application's services, by their names in the store", () => {
    const peers = [
      { path: '/work/orders', name: '@acme/orders', application: 'Acme', hub: url },
      { path: '/work/inventory', name: 'inventory', application: 'Acme', hub: url },
      { path: '/work/shop/orders', name: 'orders', application: 'shop' },
    ];

    expect(hubTargetOf(peers[0]!, peers)).toEqual({ url, descriptor: { kind: 'application', name: 'Acme' }, projects: ['acme-orders', 'inventory'] });
  });

  it('sends a project of no application alone, as the project it is', () => {
    expect(hubTargetOf({ path: '/work/customers', name: 'customers', hub: url }, [])).toEqual({ url, descriptor: { kind: 'project', name: 'customers', id: 'customers' }, projects: ['customers'] });
  });

  it('sends a scoped project of no application under its id in the store, while naming it by its own name', () => {
    const customers = { path: '/work/customers', name: '@acme/customers', hub: url };

    // '@acme/customers': leading @ dropped, '/' becomes a dash.
    expect(hubTargetOf(customers, [])).toEqual({ url, descriptor: { kind: 'project', name: '@acme/customers', id: 'acme-customers' }, projects: ['acme-customers'] });
  });

  it('sends nothing for a project that declares no repository', () => {
    expect(hubTargetOf({ path: '/work/customers', name: 'customers', application: 'Acme' }, [])).toBeUndefined();
  });
});

describe('the words for a refused publication', () => {
  const REFUSALS: readonly HubRefusal[] = ['not-a-url', 'denied', 'not-found', 'unreachable', 'holds-another', 'holds-files', 'commit-failed', 'kept-moving', 'push-refused', 'protected-branch'];

  it('gives each refusal words of its own, in every language: each asks the user something different', () => {
    for (const catalog of [CATALOGS.en, CATALOGS.fr]) {
      const said = REFUSALS.map((refusal) => catalog[refusalKey(refusal)]);
      expect(said.every((words) => typeof words === 'string' && words !== '')).toBe(true);
      expect(new Set(said).size).toBe(REFUSALS.length);
    }
  });
});

