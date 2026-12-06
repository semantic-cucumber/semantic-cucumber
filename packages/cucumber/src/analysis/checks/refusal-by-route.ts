import { pageVariableOf, type PageDeclaration } from '../declarations/pages';
import type { StepDeclaration } from '../declarations/step-declarations';
import { ACCESS_REFUSAL_ROLES } from '../../vocabulary/page-access';

export interface RefusalByRoute {
  readonly file: string;
  readonly line: number;
  readonly action: string;
  readonly expression: string;
}

/**
 * The `RouteIs` given a page of a 401 or a 403. The When plays on past such a refusal, and the case of its use case
 * stays nominal: only `Then.UI.AccessDenied` stops the When at it and tells the report a refusal.
 */
export function refusalsByRoute(declarations: readonly StepDeclaration[], pages: readonly PageDeclaration[]): RefusalByRoute[] {
  const refusalPages = new Set(pages.filter((page) => page.kind === 'page' && ACCESS_REFUSAL_ROLES.includes(page.role)).map((page) => page.variable));
  const isRefusalPage = (written: string): boolean => refusalPages.has(pageVariableOf(written));
  return declarations.flatMap(({ file, line, source, routePage }) =>
    routePage !== undefined && isRefusalPage(routePage) ? [{ file, line, action: source, expression: routePage }] : [],
  );
}
