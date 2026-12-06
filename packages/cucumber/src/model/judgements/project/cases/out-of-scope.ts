import type { TargetedResource } from '../../../facts/run/observed-run';

/** Only when both sides declared a scope: without one, nothing tells the resource is someone else's. */
export function isOutOfScope(actorScopes: readonly string[], target: TargetedResource): boolean {
  return actorScopes.length > 0 && target.scopes.length > 0 && !target.scopes.some((scope) => actorScopes.includes(scope));
}
