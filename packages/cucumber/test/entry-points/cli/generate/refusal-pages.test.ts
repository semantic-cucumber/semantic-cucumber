import { describe, expect, it } from 'vitest';
import { refusalPage, refusalRouteProblem } from '../../../../src/entry-points/cli/generate/refusal-pages';
import { pageConstant } from '../../../../src/authoring/templates/templates';
import { PageRole } from '../../../../src/vocabulary/page-access';

describe('the page a refusal lands on', () => {
  it('is named after its route', () => {
    expect(pageConstant(refusalPage('/not-found', PageRole.NOT_FOUND, { css: 'main' }).name)).toBe('NotFoundPage');
  });

  // 403Page is no identifier: the init.ts that imports it would compile no more.
  it('is named after its refusal when its route gives a name starting with a digit, its route kept', () => {
    expect(refusalPage('/403', PageRole.FORBIDDEN, { css: 'main' })).toMatchObject({ route: '/403', role: PageRole.FORBIDDEN });
    expect(pageConstant(refusalPage('/403', PageRole.FORBIDDEN, { css: 'main' }).name)).toBe('ForbiddenPage');
    expect(pageConstant(refusalPage('/401', PageRole.UNAUTHENTICATED, { css: 'main' }).name)).toBe('UnauthenticatedPage');
    expect(pageConstant(refusalPage('/404-page', PageRole.NOT_FOUND, { css: 'main' }).name)).toBe('NotFoundPage');
  });

  it('is accepted at a route of digits, and refused when the name it takes is a page of the suite already', () => {
    expect(refusalRouteProblem('/403', PageRole.FORBIDDEN, [])).toBeUndefined();
    expect(refusalRouteProblem('/403', PageRole.FORBIDDEN, [{ kind: 'page', name: 'forbidden', route: '/forbidden', scope: { css: 'main' }, role: PageRole.FORBIDDEN }])).toBe('wizard.refusalPage.taken');
  });
});
