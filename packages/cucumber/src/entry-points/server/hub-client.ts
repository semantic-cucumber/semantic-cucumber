import { CONTROL_ROUTE, type ServerIdentity } from './project-hub';
import type { ProjectLaunch } from '../../workspace/registry/project-launch';

/** How long a command waits for a server to answer before deciding there is none. */
const LOOK_TIMEOUT_MS = 1000;

/** The semantic-cucumber server listening on `port`, if any — another program there is none. */
export async function locateServer(port: number): Promise<ServerIdentity | undefined> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${CONTROL_ROUTE}`, { signal: AbortSignal.timeout(LOOK_TIMEOUT_MS) });
    if (!response.ok) return undefined;
    const identity = (await response.json()) as Partial<ServerIdentity>;
    return identity.product === 'semantic-cucumber' ? (identity as ServerIdentity) : undefined;
  } catch {
    return undefined;
  }
}

/** How many ports from the one asked for a server may stand on: the next free one when it was taken. */
export const PORTS_LOOKED_AT = 5;

/** The first semantic-cucumber server from `port` on, and where. */
export async function findServerFrom(port: number): Promise<{ readonly port: number; readonly identity: ServerIdentity } | undefined> {
  for (let at = port; at < port + PORTS_LOOKED_AT; at += 1) {
    const identity = await locateServer(at);
    if (identity !== undefined) return { port: at, identity };
  }
  return undefined;
}

/** Confides a project to the server on `port`; answers its id there. */
export async function confideProject(port: number, launch: ProjectLaunch): Promise<string> {
  const response = await fetch(`http://127.0.0.1:${port}${CONTROL_ROUTE}/projects`, { method: 'POST', body: JSON.stringify(launch) });
  if (!response.ok) throw new Error(`The server on port ${port} refused the project: ${await response.text()}`);
  return ((await response.json()) as { id: string }).id;
}

/**
 * Whether a tab shows the project `id` on the server at `port`, waiting up to `waitMs` for one to say so: tabs
 * of a server just started need a beat to find it again.
 */
export async function tabShowing(port: number, id: string, waitMs: number): Promise<boolean> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}${CONTROL_ROUTE}/tabs/${encodeURIComponent(id)}`);
      if (response.ok && ((await response.json()) as { showing: boolean }).showing) return true;
    } catch {
      // Not answering yet: as if no tab showed it.
    }
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
