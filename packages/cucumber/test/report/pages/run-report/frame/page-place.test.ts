import { describe, expect, it } from 'vitest';
import { brandHrefOf, projectPathToKeep } from '../../../../../src/report/pages/run-report/frame/page-place';

const projects = [
  { id: 'acme-orders', name: 'acme-orders', current: true },
  { id: 'acme-storefront', name: 'acme-storefront', current: false },
];

describe('the path a served report keeps', () => {
  it('writes the current project in the path of a served page, the rest of the path kept', () => {
    expect([projectPathToKeep([], projects, true, '/execution'), projectPathToKeep([], projects, true, '/projects/other/execution')]).toEqual([
      '/projects/acme-orders/execution',
      '/projects/acme-orders/execution',
    ]);
  });

  it('keeps the path already written, a file, a single project and a report of several services', () => {
    expect([
      projectPathToKeep([], projects, true, '/projects/acme-orders/execution'),
      projectPathToKeep([], projects, false, '/execution'),
      projectPathToKeep([], projects.slice(0, 1), true, '/execution'),
      projectPathToKeep(
        [
          { index: 0, name: 'orders' },
          { index: 1, name: 'shipping' },
        ],
        projects,
        true,
        '/execution',
      ),
      projectPathToKeep([], [{ ...projects[0]!, current: false }, projects[1]!], true, '/execution'),
    ]).toEqual([null, null, null, null, null]);
  });
});

describe('where the mark of the header leads', () => {
  it("served, to the home page of the project in the path; exported for Pages, to the site's home", () => {
    expect([
      brandHrefOf('/projects/acme-orders/execution', { served: true, site: false }, []),
      brandHrefOf('/app/projects/acme-orders/index.html', { served: false, site: true }, []),
    ]).toEqual(['/projects/acme-orders/home', '../../']);
  });

  it('nowhere from a file, nor from a page of Pages that shows several services', () => {
    expect([
      brandHrefOf('/work/reports/semantic-report.html', { served: false, site: false }, []),
      brandHrefOf('/app/projects/acme-orders/index.html', { served: false, site: true }, [{ index: 0, name: 'orders' }]),
    ]).toEqual([null, null]);
  });
});
