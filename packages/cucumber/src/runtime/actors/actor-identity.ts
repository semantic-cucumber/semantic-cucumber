import type { Actor } from './actor';

/** What the class of an actor keeps from the steps and the library reads. */
interface ActorIdentity {
  readonly unnamed: Actor['unnamed'];
  roles: Actor['roles'];
  assignRoles: Actor['assignRoles'];
  credentials: Actor['credentials'];
  authenticate?: Actor['authenticate'];
  scopes: Actor['scopes'];
  signOut: Actor['signOut'];
}

/** TypeScript keeps a protected member from everyone but the class, the library included. */
export function identityOf(actor: Actor): ActorIdentity {
  return actor as unknown as ActorIdentity;
}
