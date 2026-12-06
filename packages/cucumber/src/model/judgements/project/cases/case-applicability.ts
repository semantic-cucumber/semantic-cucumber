import type { ActionDeclaration, HttpRoute } from '../../../../analysis/declarations/actions';
import { UNREAD_ACCESS, type HttpAccess, type OutcomeKind } from '../../../../vocabulary/outcome-kind';

/**
 * An action that names no resource: no route carries a path parameter, whatever its method. Such
 * an action has no 404 — nothing it names can be missing. A route under a parent
 * (`/orders/:id/lines`) is not one: the parent can. A 404 it gets still counts; it is just not owed.
 */
export function namesNoResource(routes: readonly HttpRoute[]): boolean {
  return routes.length > 0 && routes.every((route) => !hasPathParameter(route.path));
}

/** What an action asks of the scenario that calls it: a resource named in its path. */
export interface ActionShape {
  readonly namesNoResource: boolean;
}

/** An action the analysis does not know owes every case: nothing says it names no resource. */
export const UNKNOWN_SHAPE: ActionShape = { namesNoResource: false };

export function shapeOf(action: Pick<ActionDeclaration, 'routes'>): ActionShape {
  return { namesNoResource: namesNoResource(action.routes) };
}

/** An action that only reads: every route is a GET or a HEAD. */
export function isReadAction(routes: readonly HttpRoute[]): boolean {
  return routes.length > 0 && routes.every((route) => ['GET', 'HEAD'].includes(route.method.toUpperCase()));
}

function hasPathParameter(path: string): boolean {
  return /\/:[^/]+|\{[^}]+\}/.test(path);
}

/**
 * Whether a case can happen for this action at all: an action naming no resource has no 404, a route nobody needs a
 * token for has no 401, only a route asking for a right beyond the token has a 403, and only a login route refuses
 * credentials. A 404 a scenario checks is one the action can give after all — an id in the body: read from
 * what is written, so that the total does not shrink on a stack that does not play it.
 */
export function caseApplies(kind: OutcomeKind, shape: ActionShape, access: HttpAccess = UNREAD_ACCESS, written = false): boolean {
  if (kind === 'notFound') return !shape.namesNoResource || written;
  if (kind === 'unauthenticated') return access === 'authenticated' || access === 'restricted';
  if (kind === 'forbidden') return access === 'restricted';
  if (kind === 'credentialsRefused') return access === 'login';
  return true;
}

/** A case no scenario writes: the one to write. Written but not proven by this run (not played here, or failed), it is not missing. */
export function isUnwritten(entry: { readonly covered: boolean; readonly written?: boolean }): boolean {
  return !entry.covered && entry.written !== true;
}

/** The cases a coverage score may count: expected and applicable. */
export function isDecidable(entry: { readonly expected: boolean; readonly applies: boolean }): boolean {
  return entry.expected && entry.applies;
}
