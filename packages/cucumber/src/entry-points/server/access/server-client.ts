import { randomBytes } from 'node:crypto';
import os from 'node:os';
import { serverAccessFile } from '../../../configuration/user/registry-location';
import { RIGHT_HEADER } from '../../../report/shell/served/page-right';
import { ServiceUnavailable } from '../../../support/failures/service-unavailable';
import type { ProjectLaunch } from '../../../workspace/registry/project-launch';
import type { ServerProof } from './access-routes';
import { CONTROL_ROUTE } from './control-route';
import { readServerAccess } from './server-access-file';
import { provesItself } from './server-proof';
import type { ServerIdentity } from '../project-hub';

/** How long a command waits for a server to answer before deciding there is none. */
const LOOK_TIMEOUT_MS = 1000;

/** A server known to be there may be rendering a large report, and answers nothing else meanwhile. */
const BUSY_TIMEOUT_MS = 30_000;

/** How long a command waits for the port of a server that stops. */
const STOP_TIMEOUT_MS = 5000;

/** How many ports from the one asked for a server may stand on: the next free one when it was taken. */
export const PORTS_LOOKED_AT = 5;

export interface LocatedServer extends ServerIdentity {
  readonly protocol: number;
}

const VERSION = /^\d+\.\d+\.\d+(-[\w.]+)?$/;

/** Too old to prove itself, or another account's. */
export type UnprovenServer = { readonly kind: 'former'; readonly version: string } | { readonly kind: 'foreign' };

interface ProvenServer {
  readonly protocol: number;
  readonly version: string;
  readonly headers: Readonly<Record<string, string>>;
}

export function userAccessFile(port: number): string {
  return serverAccessFile({ platform: process.platform, env: process.env, home: os.homedir() }, port);
}

/**
 * The commands' side of the server. Any program may listen on its port, one of another account included: nothing is
 * sent, neither the token nor a project, before the program answers a challenge only the user's server can.
 */
export class ServerClient {
  constructor(private readonly accessFile: (port: number) => string = userAccessFile) {}

  async locate(port: number): Promise<LocatedServer | undefined> {
    const server = await this.proven(port);
    if (server === undefined) return undefined;
    try {
      const response = await fetch(addressOf(port, CONTROL_ROUTE), { headers: server.headers, signal: AbortSignal.timeout(LOOK_TIMEOUT_MS) });
      if (!response.ok) return undefined;
      return { ...((await response.json()) as ServerIdentity), protocol: server.protocol, version: server.version };
    } catch {
      return undefined;
    }
  }

  async findFrom(port: number): Promise<{ readonly port: number; readonly identity: LocatedServer } | undefined> {
    for (let at = port; at < port + PORTS_LOOKED_AT; at += 1) {
      const identity = await this.locate(at);
      if (identity !== undefined) return { port: at, identity };
    }
    return undefined;
  }

  async confide(port: number, launch: ProjectLaunch): Promise<string> {
    const response = await this.asked(port, `${CONTROL_ROUTE}/projects`, JSON.stringify(launch));
    if (!response.ok) throw new ServiceUnavailable(`The server on port ${port} refused the project: ${await response.text()}`);
    return ((await response.json()) as { id: string }).id;
  }

  async ticket(port: number): Promise<string> {
    const response = await this.asked(port, `${CONTROL_ROUTE}/tickets`);
    if (!response.ok) throw new ServiceUnavailable(`The server on port ${port} refused to open a page: ${await response.text()}`);
    return ((await response.json()) as { ticket: string }).ticket;
  }

  /** Reads a page's data, once the server proved itself; none when it did not, or does not know the address. */
  async read(port: number, route: string): Promise<unknown> {
    const server = await this.proven(port, BUSY_TIMEOUT_MS);
    if (server === undefined) return undefined;
    const response = await fetch(addressOf(port, route), { headers: server.headers });
    return response.ok ? response.json() : undefined;
  }

  /**
   * Whether a tab shows the project `id` on the server at `port`, waiting up to `waitMs` for one to say so: tabs
   * of a server just started need a beat to find it again.
   */
  async tabShowing(port: number, id: string, waitMs: number): Promise<boolean> {
    const deadline = Date.now() + waitMs;
    for (;;) {
      // Not answering yet: as if no tab showed it.
      const answer = (await this.read(port, `${CONTROL_ROUTE}/tabs/${encodeURIComponent(id)}`).catch(() => undefined)) as { showing: boolean } | undefined;
      if (answer?.showing === true) return true;
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  /** Asks the server on `port` to stop; answers the projects it served, for a server taking over. None when it does not. */
  async stop(port: number): Promise<ProjectLaunch[] | undefined> {
    try {
      const response = await this.asked(port, `${CONTROL_ROUTE}/stop`);
      if (!response.ok) return undefined;
      const { launches } = (await response.json()) as { launches: ProjectLaunch[] };
      // The port frees once the old server is gone: the new one must not land on the next port instead.
      const deadline = Date.now() + STOP_TIMEOUT_MS;
      while (Date.now() < deadline && (await this.locate(port)) !== undefined) await new Promise((resolve) => setTimeout(resolve, 100));
      return launches;
    } catch {
      return undefined;
    }
  }

  /**
   * What holds `port` when it is a server that did not prove itself the user's. Only said to the user, since anyone may
   * claim it: nothing is sent to it, and a version that is none is not repeated.
   */
  async unprovenAt(port: number): Promise<UnprovenServer | undefined> {
    try {
      const claim = (await answerOf(addressOf(port, CONTROL_ROUTE))) as Partial<ServerIdentity>;
      if (claim.product !== 'semantic-cucumber') return undefined;
      if (await speaksOfProof(port)) return { kind: 'foreign' };
      return typeof claim.version === 'string' && VERSION.test(claim.version) ? { kind: 'former', version: claim.version } : undefined;
    } catch {
      return undefined;
    }
  }

  private async asked(port: number, route: string, body?: string): Promise<Response> {
    const server = await this.proven(port, BUSY_TIMEOUT_MS);
    const stopped = new ServiceUnavailable(`The server on port ${port} stopped answering.`);
    if (server === undefined) throw stopped;
    return fetch(addressOf(port, route), { method: 'POST', headers: server.headers, ...(body === undefined ? {} : { body }) }).catch(() => {
      throw stopped;
    });
  }

  private async proven(port: number, waitMs: number = LOOK_TIMEOUT_MS): Promise<ProvenServer | undefined> {
    const access = readServerAccess(this.accessFile(port), port);
    if (access === undefined) return undefined;
    const challenge = randomBytes(24).toString('base64url');
    try {
      const response = await fetch(addressOf(port, `${CONTROL_ROUTE}/proof/${challenge}`), { signal: AbortSignal.timeout(waitMs) });
      if (!response.ok) return undefined;
      const { protocol, version, proof } = (await response.json()) as ServerProof;
      return provesItself(access.token, challenge, { protocol, port, version }, proof) ? { protocol, version, headers: { [RIGHT_HEADER]: access.token } } : undefined;
    } catch {
      return undefined;
    }
  }
}

async function answerOf(address: string): Promise<unknown> {
  return (await fetch(address, { signal: AbortSignal.timeout(LOOK_TIMEOUT_MS) })).json();
}

/** A server from before the proof answers any address it does not know with a page. */
async function speaksOfProof(port: number): Promise<boolean> {
  const answer = await answerOf(addressOf(port, `${CONTROL_ROUTE}/proof/${randomBytes(24).toString('base64url')}`)).catch(() => undefined);
  return typeof (answer as Partial<ServerProof> | undefined)?.proof === 'string';
}

function addressOf(port: number, route: string): string {
  return `http://127.0.0.1:${port}${route}`;
}
