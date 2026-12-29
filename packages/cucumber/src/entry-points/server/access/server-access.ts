import { createHmac, randomBytes } from 'node:crypto';
import { pageProofText } from '../../../report/shell/served/page-right';
import { proofOf, sameSecret, type ServerClaim } from './server-proof';

/** Who asks: the user's own command, which holds the token, or a page it opened, which holds the page key. */
export type Right = 'command' | 'page';

export const TICKET_LIFETIME_MS = 10 * 60_000;
const TICKETS_WAITING = 50;

/** What lets a request act on this server, for as long as it runs: nothing of it outlives the process. */
export class ServerAccess {
  private readonly pageKey: string;
  /** By ticket, when it was given, the oldest first. */
  private readonly tickets = new Map<string, number>();

  constructor(
    readonly token: string = randomBytes(32).toString('base64url'),
    private readonly now: () => number = Date.now,
  ) {
    this.pageKey = createHmac('sha256', token).update('page-key').digest('base64url');
  }

  rightOf(presented: string | undefined): Right | undefined {
    if (presented === undefined) return undefined;
    if (sameSecret(presented, this.token)) return 'command';
    return sameSecret(presented, this.pageKey) ? 'page' : undefined;
  }

  proof(challenge: string, claim: ServerClaim): string {
    return proofOf(this.token, challenge, claim);
  }

  /** What tells a page that this server is the one that gave it its key. */
  pageProof(challenge: string): string {
    return createHmac('sha256', this.pageKey).update(pageProofText(challenge)).digest('hex');
  }

  ticket(): string {
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, this.now());
    for (const oldest of this.tickets.keys()) {
      if (this.tickets.size <= TICKETS_WAITING) break;
      this.tickets.delete(oldest);
    }
    return ticket;
  }

  pageKeyFor(ticket: unknown): string | undefined {
    if (typeof ticket !== 'string') return undefined;
    const given = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    return given !== undefined && this.now() - given < TICKET_LIFETIME_MS ? this.pageKey : undefined;
  }
}
