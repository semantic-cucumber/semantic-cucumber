import type { OperationKind } from '../../analysis/phrases/operations';

/**
 * How a dependency serves a scenario: what it answers is read, what the scenario sends it is written. A
 * dependency stays a dependency either way — a write that fails breaks the action as much as a read.
 */
export type DependencyRole = 'read' | 'written' | 'read-written';

/** What the model knows of one operation in one scenario, enough to say its role. */
export interface DependencyUse {
  readonly kind?: OperationKind;
  /** The scenario puts it down. */
  readonly failing: boolean;
  /** The scenario stubs an answer the application reads: a body, or a business refusal. */
  readonly answered: boolean;
  /** Its system sends out of the application: a mail, an event, a push. */
  readonly emits: boolean;
}

/** Decided on 09/10; an operation no declaration qualifies gets no role, never a guessed one. */
export function dependencyRole(use: DependencyUse): DependencyRole | undefined {
  if (use.emits) return 'written';
  if (use.kind === 'query') return 'read';
  if (use.kind === 'command') return use.failing || use.answered ? 'read-written' : 'written';
  return undefined;
}

/** The role of a system over several operations or scenarios: read somewhere and written elsewhere is both. */
export function unionOfRoles(roles: Iterable<DependencyRole | undefined>): DependencyRole | undefined {
  let read = false;
  let written = false;
  for (const role of roles) {
    if (role === 'read' || role === 'read-written') read = true;
    if (role === 'written' || role === 'read-written') written = true;
  }
  if (read && written) return 'read-written';
  return read ? 'read' : written ? 'written' : undefined;
}
