import { Actors } from '@semantic-cucumber/cucumber/front';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken, type Claims } from '../../../../../shared/src/tokens.ts';

// The front never checks a signature: any secret makes a token it reads like the one customers gives.
const ANY_SECRET = 'storefront-ti';

function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '.');
}

/** A customer's e-mail, derived from the name: the same for an actor and for an e-mail written in a phrase. */
export function customerEmail(name: string): string {
  return `${slugOf(name)}@demo-shop.test`;
}

/** Someone who shops — or, given the role, manages the catalog — signed in with the token customers would give. */
export class Customer extends Actors.Human {
  private expired = false;

  get email(): string {
    return customerEmail(this.unnamed ? 'customer' : this.name);
  }

  /** The session is still presented, but its token is past its expiry. */
  expireSession(): void {
    this.expired = true;
  }

  protected override credentials(): Credentials {
    const claims: Claims = { kind: this.roles.includes('merchandiser') ? 'merchandiser' : 'customer', sub: this.email };
    const expiry = this.expired ? { exp: Math.floor(Date.now() / 1000) - 60 } : {};
    return { cookies: { session: signToken({ ...claims, ...expiry }, ANY_SECRET) } };
  }
}

/** The token customers answers a successful sign-in with, for the person behind this e-mail. */
export function sessionTokenFor(email: string): string {
  return signToken({ kind: 'customer', sub: email }, ANY_SECRET);
}
