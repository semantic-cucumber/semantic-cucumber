import { accessesSaid, PAGE_ACCESSES, type PageAccess } from './outcome-kind';
import { pageRouteMiswritten } from './route-pattern';

/**
 * A page's access outcome, not its content, modeled on HTTP statuses. It classifies the outcome, not the
 * destination: `/login` is `CONTENT` (one goes there on purpose), `/unauthorized` is `UNAUTHENTICATED`.
 */
export enum PageRole {
  /** An ordinary page (200). The default. 🖥️ */
  CONTENT = 'CONTENT',
  /** Rejected for lack of identity (401): logging in is the remedy. 🔑 */
  UNAUTHENTICATED = 'UNAUTHENTICATED',
  /** Rejected for lack of right (403): no remedy as this actor. 🔒 */
  FORBIDDEN = 'FORBIDDEN',
  /** Missing resource (404). ❓ */
  NOT_FOUND = 'NOT_FOUND',
}

/** The roles of a page a refusal of access lands on: an unknown address (404) is none. */
export const ACCESS_REFUSAL_ROLES: readonly string[] = [PageRole.UNAUTHENTICATED, PageRole.FORBIDDEN];

/** The pages a refusal lands on, by the name the command line gives them and the status they stand for. */
export const REFUSAL_PAGES = [
  { name: 'unauthenticated', role: PageRole.UNAUTHENTICATED, status: 401 },
  { name: 'forbidden', role: PageRole.FORBIDDEN, status: 403 },
  { name: 'not-found', role: PageRole.NOT_FOUND, status: 404 },
] as const;
export type RefusalRole = (typeof REFUSAL_PAGES)[number]['role'];
export type RefusalName = (typeof REFUSAL_PAGES)[number]['name'];

/**
 * Who may see the page, declared on a content page as a use case declares who may play it: never deduced from a run,
 * where a page reached may still show nothing of its content. A page a refusal lands on takes none.
 */
export type PageAccessDefinition =
  | { role?: PageRole.CONTENT; access: PageAccess }
  | { role: PageRole.UNAUTHENTICATED | PageRole.FORBIDDEN | PageRole.NOT_FOUND; access?: never };

/** The definition of a page, refused when its route is not written from its first `/`, with the route to write. */
export function withWrittenRoute<Definition extends { route: string; description: string }>(definition: Definition): Definition {
  const miswritten = pageRouteMiswritten(definition.route);
  if (miswritten === undefined) return definition;
  if (miswritten.declaresAQuery === true) {
    throw new Error(
      `The route of the page "${definition.description}" (${definition.route}) declares a query, but a page is known by its path. ` +
        `Write route: '${miswritten.corrected}', and give the query when opening it, as in open(page, params, { query: { … } }).`,
    );
  }
  const write = miswritten.corrected === undefined ? 'Write the path that follows the address of the application' : `Write route: '${miswritten.corrected}'`;
  throw new Error(`The route of the page "${definition.description}" (${definition.route}) is not written from its first /. ${write}.`);
}

export function declaredAccessOf(definition: { route: string; description: string; role?: PageRole; access?: unknown }): PageAccess | undefined {
  const named = `The page "${definition.description}" (${definition.route})`;
  if ((definition.role ?? PageRole.CONTENT) !== PageRole.CONTENT) {
    if (definition.access !== undefined) throw new Error(`${named} is where a refusal lands: it takes no access, only its role.`);
    return undefined;
  }
  if (!PAGE_ACCESSES.includes(definition.access as PageAccess)) {
    throw new Error(`${named} does not say who may see it: write access: ${accessesSaid(PAGE_ACCESSES)}.`);
  }
  return definition.access as PageAccess;
}
