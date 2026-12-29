import type { Server } from 'node:http';
import type { ControlAnswer } from './control-answer';
import { CONTROL_ROUTE } from './access/control-route';
import { CONTROL_PROTOCOL } from './access/server-proof';
import { ServerAccess } from './access/server-access';
import { removeServerAccess, writeServerAccess } from './access/server-access-file';
import { ServiceUnavailable } from '../../support/failures/service-unavailable';
import { serveReport, type ServeOptions } from './serve';
import { ProjectHub, type HubSurroundings } from './project-hub';

/** Without a request nor a run for that long, the server stops by itself: nobody is reading it. */
const IDLE_LIMIT_MS = 30 * 60 * 1000;

export interface ForegroundServer {
  readonly port: number;
  readonly hub: HubSurroundings;
  /** Where the server on a port leaves its access to the user's commands. */
  readonly accessFile: (port: number) => string;
  readonly writeSetting: ServeOptions['settings'];
  /** Ends the process: asked to stop, or idle. */
  readonly exit: (reason: 'stopped' | 'idle') => void;
  readonly onReady: (url: string) => void;
  /** The server listens, but no command could act on it. */
  readonly onUnreachable: (error: ServiceUnavailable) => void;
  readonly now?: () => number;
  readonly idleLimitMs?: number;
  readonly checkEveryMs?: number;
}

/** The file through which the user's commands act on the server: there while it listens, gone after. */
class AccessLeftToCommands {
  private port: number | undefined;

  constructor(
    private readonly token: string,
    private readonly fileFor: (port: number) => string,
  ) {}

  leaveFor(port: number): ServiceUnavailable | undefined {
    this.port = port;
    const file = this.fileFor(port);
    try {
      writeServerAccess(file, { protocol: CONTROL_PROTOCOL, port, pid: process.pid, token: this.token });
      return undefined;
    } catch (error) {
      return new ServiceUnavailable(`The server cannot write ${file}, which its commands need: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  takeBack(): void {
    if (this.port !== undefined) removeServerAccess(this.fileFor(this.port), this.port, this.token);
  }
}

/**
 * The one server, in this process: what `semantic-cucumber server --foreground` runs, detached from the
 * command that started it. It stops when asked — answering with the projects a server taking over must confide
 * again — or when idle.
 */
export function runForegroundServer(options: ForegroundServer): { readonly server: Server; readonly hub: ProjectHub } {
  const now = options.now ?? Date.now;
  const hub = new ProjectHub(options.hub);
  const access = new ServerAccess();
  const left = new AccessLeftToCommands(access.token, options.accessFile);
  let lastActivity = now();
  const touch = (): void => {
    lastActivity = now();
  };
  const exit = (reason: 'stopped' | 'idle'): void => {
    left.takeBack();
    options.exit(reason);
  };
  const stop = (): ControlAnswer => {
    setTimeout(() => exit('stopped'), 50);
    return { status: 200, body: JSON.stringify({ launches: hub.launches() }), contentType: 'application/json; charset=utf-8' };
  };
  const server = serveReport(
    (route) => {
      touch();
      return hub.render(route);
    },
    (url) => {
      // Before it says it listens: a command that hears it must find how to act on it.
      const failure = left.leaveFor(Number(new URL(url).port));
      if (failure === undefined) options.onReady(url);
      else options.onUnreachable(failure);
    },
    {
      access,
      version: options.hub.version,
      runs: (prefix) => {
        touch();
        return hub.runs(prefix);
      },
      data: (route) => {
        touch();
        return hub.data(route);
      },
      control: (route, method, right) => {
        touch();
        if (route === `${CONTROL_ROUTE}/stop` && method === 'POST') return stop;
        return hub.control(route, method, right);
      },
      ...(options.writeSetting !== undefined ? { settings: options.writeSetting } : {}),
      listening: { port: options.port },
    },
  );
  const watch = setInterval(() => {
    if (hub.isRunning()) touch();
    else if (now() - lastActivity >= (options.idleLimitMs ?? IDLE_LIMIT_MS)) exit('idle');
  }, options.checkEveryMs ?? 60_000);
  watch.unref();
  server.on('close', () => {
    clearInterval(watch);
    left.takeBack();
  });
  return { server, hub };
}
