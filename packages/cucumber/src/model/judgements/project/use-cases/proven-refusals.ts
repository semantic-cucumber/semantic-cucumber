import type { PermissionContext, ProvenRefusal } from '../model';

export type { ProvenRefusal };

/** A success grants the right in the matrix: the refusals the same actor met elsewhere are read here, not judged again. */
export function provenRefusalsOf(contexts: readonly PermissionContext[], actor: string): ProvenRefusal[] {
  const refusals = new Map<string, ProvenRefusal>();
  for (const context of contexts) {
    if (context.actor !== actor) continue;
    for (const { code, grant, reason } of context.outcomes) {
      if (grant === 'refused') refusals.set(`${code} ${reason ?? ''}`, { code, reason });
    }
  }
  return [...refusals.values()];
}
