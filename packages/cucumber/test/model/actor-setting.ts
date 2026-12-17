import type { ActorSetting } from '../../src/model/scenario-model';

export function actorSetting(actor: string, parts: Partial<Omit<ActorSetting, 'actor'>> = {}): ActorSetting {
  return { actor, roles: [], rolesExplicit: false, access: [], facts: [], authentications: [], ...parts };
}
