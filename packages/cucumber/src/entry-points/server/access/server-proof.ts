import { createHmac, timingSafeEqual } from 'node:crypto';

/** A command shares no server that speaks another protocol than its own. */
export const CONTROL_PROTOCOL = 1;

/** What a server claims to be: proven whole, or another program could answer with a proof and a version of its own. */
export interface ServerClaim {
  readonly protocol: number;
  readonly port: number;
  readonly version: string;
}

/** What only the holder of the token can answer to a challenge. The token itself is never sent to be checked. */
export function proofOf(token: string, challenge: string, { protocol, port, version }: ServerClaim): string {
  return createHmac('sha256', token).update(JSON.stringify(['server-proof', protocol, port, version, challenge])).digest('base64url');
}

export function provesItself(token: string, challenge: string, claim: ServerClaim, proof: unknown): boolean {
  return typeof proof === 'string' && sameSecret(proof, proofOf(token, challenge, claim));
}

/** Compared in a time that tells nothing of where they differ. */
export function sameSecret(given: string, expected: string): boolean {
  const [left, right] = [Buffer.from(given), Buffer.from(expected)];
  return left.length === right.length && timingSafeEqual(left, right);
}
