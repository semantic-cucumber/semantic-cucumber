import { openingPage } from '../../../report/shell/served/opening-page';
import { jsonAnswer, withFields, type ControlAnswer } from '../control-answer';
import { CONTROL_ROUTE } from './control-route';
import type { ServerAccess } from './server-access';
import type { ServerClaim } from './server-proof';

export interface ServerProof extends Omit<ServerClaim, 'port'> {
  readonly pid: number;
  readonly proof: string;
}

const PROOF = new RegExp(`^${CONTROL_ROUTE}/(proof|page-proof)/([A-Za-z0-9_-]{16,128})$`);

export function accessRoute(route: string, method: string, access: ServerAccess, claim: ServerClaim): ((body: string) => ControlAnswer) | undefined {
  const [, proven, challenge] = (method === 'GET' ? PROOF.exec(route) : null) ?? [];
  if (proven === 'page-proof' && challenge !== undefined) return () => jsonAnswer({ proof: access.pageProof(challenge) });
  if (challenge !== undefined) {
    const { protocol, version } = claim;
    return () => jsonAnswer({ protocol, version, pid: process.pid, proof: access.proof(challenge, claim) } satisfies ServerProof);
  }
  if (route === '/open' && method === 'GET') return () => ({ status: 200, body: openingPage(`${CONTROL_ROUTE}/page-key`), contentType: 'text/html; charset=utf-8' });
  if (method !== 'POST') return undefined;
  if (route === `${CONTROL_ROUTE}/tickets`) return () => jsonAnswer({ ticket: access.ticket() });
  if (route === `${CONTROL_ROUTE}/page-key`) {
    return withFields(({ ticket }) => {
      const key = access.pageKeyFor(ticket);
      return key === undefined ? { status: 401, body: 'spent or unknown ticket' } : jsonAnswer({ key });
    });
  }
  return undefined;
}

/** The address that gives the page at `page` the right to act, once. The ticket stays in the browser: a fragment is never sent. */
export function openingAddress(base: string, page: string, ticket: string): string {
  return `${base}open?to=${encodeURIComponent(page).replaceAll('%2F', '/')}#${ticket}`;
}
