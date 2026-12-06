import type { Server } from 'node:http';
import type { ControlAnswer } from './control-answer';
import { serveReport, type ServeOptions } from './serve';
import { CONTROL_ROUTE, ProjectHub, type HubSurroundings } from './project-hub';

/** Without a request nor a run for that long, the server stops by itself: nobody is reading it. */
const IDLE_LIMIT_MS = 30 * 60 * 1000;

export interface ForegroundServer {
  readonly port: number;
  readonly hub: HubSurroundings;
  readonly writeSetting: ServeOptions['settings'];
  /** Ends the process: asked to stop, or idle. */
  readonly exit: (reason: 'stopped' | 'idle') => void;
  readonly onReady: (url: string) => void;
  readonly now?: () => number;
  readonly idleLimitMs?: number;
  readonly checkEveryMs?: number;
}

/**
 * The one server, in this process: what `semantic-cucumber server --foreground` runs, detached from the
 * command that started it. It stops when asked — answering with the projects a server taking over must confide
 * again — or when idle.
 */
export function runForegroundServer(options: ForegroundServer): { readonly server: Server; readonly hub: ProjectHub } {
  const now = options.now ?? Date.now;
  const hub = new ProjectHub(options.hub);
  let lastActivity = now();
  const touch = (): void => {
    lastActivity = now();
  };
  const stop = (): ControlAnswer => {
    setTimeout(() => options.exit('stopped'), 50);
    return { status: 200, body: JSON.stringify({ launches: hub.launches() }), contentType: 'application/json; charset=utf-8' };
  };
  const server = serveReport(
    (route) => {
      touch();
      return hub.render(route);
    },
    options.onReady,
    {
      runs: (prefix) => {
        touch();
        return hub.runs(prefix);
      },
      data: (route) => {
        touch();
        return hub.data(route);
      },
      control: (route, method) => {
        touch();
        if (route === `${CONTROL_ROUTE}/stop` && method === 'POST') return stop;
        return hub.control(route, method);
      },
      ...(options.writeSetting !== undefined ? { settings: options.writeSetting } : {}),
      listening: { port: options.port },
    },
  );
  const watch = setInterval(() => {
    if (hub.isRunning()) touch();
    else if (now() - lastActivity >= (options.idleLimitMs ?? IDLE_LIMIT_MS)) options.exit('idle');
  }, options.checkEveryMs ?? 60_000);
  watch.unref();
  server.on('close', () => clearInterval(watch));
  return { server, hub };
}
