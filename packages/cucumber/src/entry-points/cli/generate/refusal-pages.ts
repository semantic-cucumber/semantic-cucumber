import type { MessageKey } from '../../../i18n';
import { wordsOf } from '../../../authoring/planning/naming';
import type { GenerationRequest, PageRequest, PageScopeWritten } from '../../../authoring/planning/request';
import { pageConstant } from '../../../authoring/templates/templates';
import { REFUSAL_PAGES, type RefusalRole } from '../../../vocabulary/page-access';

/** The page a refusal lands on, named after its route: `/not-found` gives `NotFoundPage`, described « Not found ». */
export function refusalPage(route: string, role: RefusalRole, scope: PageScopeWritten): PageRequest {
  return { kind: 'page', name: refusalPageName(route, role), route, scope, role };
}

// `/403` would give `403Page`, no identifier: the init.ts importing it would compile no more.
function refusalPageName(route: string, role: RefusalRole): string {
  const fromRoute = route.replace(/^\/+/, '');
  if (!/^\d/.test(pageConstant(fromRoute))) return fromRoute;
  return REFUSAL_PAGES.find((refusal) => refusal.role === role)?.name ?? fromRoute;
}

/**
 * Why the address given for a refusal cannot be declared, or nothing when it can: init writes its files one by one
 * after the confirmation, so a name taken there would stop it with a suite half written.
 */
export function refusalRouteProblem(route: string, role: RefusalRole, declared: readonly GenerationRequest[]): MessageKey | undefined {
  // Written as is between quotes in the page: a quote, a space or a query would break it or never match.
  if (!/^\/[\w\-./:]*$/.test(route)) return 'wizard.refusalPage.notAPath';
  if (wordsOf(route).length === 0) return 'wizard.refusalPage.noName';
  const constant = pageConstant(refusalPageName(route, role));
  const taken = declared.some((declaration) => declaration.kind === 'page' && (declaration.route === route || pageConstant(declaration.name) === constant));
  return taken ? 'wizard.refusalPage.taken' : undefined;
}
