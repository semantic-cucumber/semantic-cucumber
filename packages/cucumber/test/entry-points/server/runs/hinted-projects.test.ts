import { describe, expect, it } from 'vitest';
import { hintedProjectsOf } from '../../../../src/entry-points/server/runs/hinted-projects';
import type { ProjectChoice } from '../../../../src/workspace/registry/applications/project-choices';

const choice = (name: string, application?: string): ProjectChoice => ({ id: name, name, path: `/work/${name}`, current: false, ...(application !== undefined ? { application } : {}) });

describe('the projects as the grouping hint reads them', () => {
  it('carry where each is, its application, and what its last run exchanged', () => {
    const hinted = hintedProjectsOf([choice('orders', 'shop'), choice('mail')], (project) => (project.name === 'orders' ? { events: { name: 'orders', emitted: ['OrderPlaced'], received: [] } } : {}));

    expect(hinted).toEqual([
      { path: '/work/orders', name: 'orders', application: 'shop', events: { name: 'orders', emitted: ['OrderPlaced'], received: [] } },
      { path: '/work/mail', name: 'mail' },
    ]);
  });
});
