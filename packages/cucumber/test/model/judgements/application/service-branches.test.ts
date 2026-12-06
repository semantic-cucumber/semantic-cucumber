import { describe, expect, it } from 'vitest';
import { branchesApart } from '../../../../src/model/judgements/application/service-branches';

describe('the branches the services of an application are read on', () => {
  it('are said apart when two services are read on different branches, each branch with its services', () => {
    const services = [
      { name: 'orders', branch: 'feature/returns' },
      { name: 'shipping', branch: 'main' },
      { name: 'inventory', branch: 'main' },
    ];

    expect(branchesApart(services)).toEqual([
      { branch: 'feature/returns', services: ['orders'] },
      { branch: 'main', services: ['shipping', 'inventory'] },
    ]);
  });

  it('are not said when every service is read on one branch', () => {
    expect(branchesApart([{ name: 'orders', branch: 'main' }, { name: 'shipping', branch: 'main' }])).toBeUndefined();
  });

  // A service without a run, or one whose branch cannot be read, cannot be said apart: it is left out.
  it('leave out a service whose branch is not known', () => {
    expect(branchesApart([{ name: 'orders', branch: 'main' }, { name: 'shipping' }])).toBeUndefined();
  });
});
