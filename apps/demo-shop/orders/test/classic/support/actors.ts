import { signToken, type Claims } from '../../../../shared/src/tokens.ts';
import { config } from './environment.ts';

export const VISITOR = 'the visitor';

/** The customer id the service stores for a person named in a feature: the subject of their token. */
export function customerIdOf(name: string): string {
  return name.toLowerCase();
}

/** Who acts in a scenario, and with which bearer token if any. */
export class Actors {
  private readonly claimsByName = new Map<string, Claims | undefined>([[VISITOR, undefined]]);

  registerCustomer(name: string): void {
    this.claimsByName.set(name, { kind: 'customer', sub: customerIdOf(name) });
  }

  registerSupportAgent(name: string): void {
    this.claimsByName.set(name, { kind: 'support', sub: customerIdOf(name) });
  }

  signOut(name: string): void {
    this.requireKnown(name);
    this.claimsByName.set(name, undefined);
  }

  tokenOf(name: string): string | undefined {
    this.requireKnown(name);
    const claims = this.claimsByName.get(name);
    return claims === undefined ? undefined : signToken(claims, config.authSecret);
  }

  private requireKnown(name: string): void {
    if (!this.claimsByName.has(name)) throw new Error(`${name} was never introduced in this scenario.`);
  }
}
