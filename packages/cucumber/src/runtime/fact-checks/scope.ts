import { executionLog } from '../observation/execution-log';
import type { Actor } from '../actors/actor';
import { identityOf } from '../actors/actor-identity';
import { currentScenarioTraceId } from '../../model/scenario-trace';

/**
 * What a scenario declares about scopes: the resources `ResourceInScope` places, the scopes
 * `ActorHasAccessToScope` grants, and the resources the current `ActorPerforms` step targets.
 */
class ScopeLedger {
  private readonly resourcesByScenario = new Map<string, Map<string, Set<string>>>();
  private readonly granted = new WeakMap<Actor, Set<string>>();
  private pendingTargets: readonly string[] = [];

  placeResources(resources: readonly string[], scope: string): void {
    const traceId = currentScenarioTraceId();
    if (traceId === undefined) return;
    const placed = this.resourcesByScenario.get(traceId) ?? new Map<string, Set<string>>();
    for (const resource of resources) placed.set(resource, (placed.get(resource) ?? new Set()).add(scope));
    this.resourcesByScenario.set(traceId, placed);
  }

  grantScope(actor: Actor, scope: string): void {
    this.granted.set(actor, (this.granted.get(actor) ?? new Set()).add(scope));
  }

  /** While an `ActorPerforms` step runs, the resources its phrase targets. */
  async targeting<T>(resources: readonly string[], act: () => Promise<T>): Promise<T> {
    this.pendingTargets = resources;
    try {
      return await act();
    } finally {
      this.pendingTargets = [];
    }
  }

  /** Called by `Actor.performs`: the actor who acts is known there, whichever of the phrase's actors it is. */
  recordPerformedBy(actor: Actor, status?: number, emptyResponse?: boolean): void {
    const traceId = currentScenarioTraceId();
    if (traceId === undefined || this.pendingTargets.length === 0) return;
    const placed = this.resourcesByScenario.get(traceId);
    executionLog.recordScopedAct(traceId, {
      actor: actor.type,
      actorScopes: [...new Set([...identityOf(actor).scopes(), ...(this.granted.get(actor) ?? [])])],
      targets: this.pendingTargets.map((resource) => ({ resource, scopes: [...(placed?.get(resource) ?? [])] })),
      ...(status === undefined ? {} : { status }),
      ...(emptyResponse === undefined ? {} : { emptyResponse }),
    });
  }
}

export const scopeLedger = new ScopeLedger();
