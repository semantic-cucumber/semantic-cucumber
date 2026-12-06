import { spawn } from 'node:child_process';
import { answerToFailure, withFields, type ControlAnswer } from './control-answer';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { RunChannel } from './runs/run-channel';
import { SERVER_PAGE_MARK, withPageMark } from '../../report/shell/served/served-page';
import { confideProject, locateServer, tabShowing } from './hub-client';
import { portIsFree, startDetachedServer, stopServer } from './server-control';
import type { ServerIdentity } from './project-hub';
import type { ProjectLaunch } from '../../workspace/registry/project-launch';

export type { Runner } from './runs/run-channel';

/** What the command needs from the outside world, injected so a test neither opens a browser nor listens on a port. */
export interface Browser {
  readonly open: (target: string) => void;
  /** `render` receives the requested path (`/`, `/analyse`…); a caller with a single view ignores it. */
  readonly serve: (render: (route: string) => string, onReady: (url: string) => void, options?: ServeOptions) => void;
  /** The semantic-cucumber server already listening on a port; a world without one omits it. */
  readonly locate?: (port: number) => Promise<ServerIdentity | undefined>;
  /** Confides a project to that server, answering its id there. */
  readonly confide?: (port: number, launch: ProjectLaunch) => Promise<string>;
  /** Starts the one server detached, on that port, its output in `logFile`. */
  readonly start?: (port: number, logFile: string) => Promise<void>;
  /** Stops the server on that port, answering the projects it served. */
  readonly stop?: (port: number) => Promise<ProjectLaunch[] | undefined>;
  /** Whether nothing listens on that port. */
  readonly free?: (port: number) => Promise<boolean>;
  /** Whether a tab shows that project on the server at that port, waiting up to `waitMs` for one to say so. */
  readonly showing?: (port: number, id: string, waitMs: number) => Promise<boolean>;
}

/** An answer to a request a command sends the server: status, and text. */
/** What the served page may do beyond being read, and where it listens. */
export interface ServeOptions {
  /** The run button of the page at `prefix` (`''` for `/run`, `/projects/<id>` for `/projects/<id>/run`). */
  readonly runs?: (prefix: string) => RunChannel | undefined;
  readonly listening?: Listening;
  /** Writes one of the user's settings; answers why a value was refused, nothing when written. */
  readonly settings?: (key: string, value: string | undefined) => string | undefined;
  /** The data a page reads at `route`, answered as JSON rather than as a page; none for a page. */
  readonly data?: (route: string) => string | undefined;
  /** The dialogue between the commands and the server (`/__semantic-cucumber/…`): a route it answers, or none. */
  readonly control?: (route: string, method: string) => ((body: string) => ControlAnswer | Promise<ControlAnswer>) | undefined;
}

/** Writes one setting from the report's gear: `{ key, value }`, `value` absent to remove it. */
function settingsWriting(settings: ServeOptions['settings']): (body: string) => ControlAnswer {
  if (settings === undefined) return () => ({ status: 404, body: 'no settings' });
  return withFields(({ key, value }) => {
    const refusal = typeof key !== 'string' ? 'no key' : settings(key, typeof value === 'string' ? value : undefined);
    return refusal === undefined ? { status: 204 } : { status: 400, body: refusal };
  });
}

/** Where the server listens: a fixed port keeps the report's addresses across launches. */
export interface Listening {
  readonly port: number;
  /** The port asked for was taken: the report is served on the next free one, which the user must be told. */
  readonly onPortTaken?: (taken: number, used: number) => void;
}

/** How many ports after the one asked for are tried before the system picks one. */
const PORT_ATTEMPTS = 20;

/**
 * Whether a request that acts (runs the tests, writes a setting) comes from the report itself. Any page open in
 * the browser may send a request to localhost, and a fixed port makes ours easy to aim at; a browser always says
 * where a cross-origin request comes from. A request without `Origin` is not a browser's — curl, a script.
 */
export function isSameOrigin(origin: string | undefined, port: number): boolean {
  return origin === undefined || origin === `http://localhost:${port}` || origin === `http://127.0.0.1:${port}`;
}

/**
 * Whether a request is addressed to this machine by name. A page whose domain an attacker rebinds onto 127.0.0.1
 * reaches the server with its own name in `Host`, and could read the settings, the local paths and the models; the
 * port is left free, as a forwarded port (an SSH tunnel, a remote editor) is another one of localhost.
 */
export function isAddressedToLocalhost(host: string | undefined): boolean {
  if (host === undefined) return true;
  const name = host.replace(/:\d+$/, '').toLowerCase();
  return name === 'localhost' || name === '127.0.0.1';
}

/** Answers 403 to a request addressed to another host, or acting from another page, before anything else reads it. */
function refusedAsForeign(request: IncomingMessage, response: ServerResponse, port: number): boolean {
  const refusal = !isAddressedToLocalhost(request.headers.host)
    ? 'forbidden host'
    : request.method === 'POST' && !isSameOrigin(request.headers.origin, port)
      ? 'forbidden origin'
      : undefined;
  if (refusal !== undefined) response.writeHead(403).end(refusal);
  return refusal !== undefined;
}

/**
 * Regenerated on every load, so a refresh shows the analysis of the scenario being written. The port is fixed
 * (4242 by default) so the report's addresses survive a restart; when taken, the next free one is used and announced.
 * Returns the server so a test can close it.
 */
export function serveReport(
  render: (route: string) => string,
  onReady: (url: string) => void,
  { runs, listening, settings, control, data }: ServeOptions = {},
): Server {
  const listeningPort = (): number => {
    const address = server.address();
    return typeof address === 'object' && address !== null ? address.port : 0;
  };

  const server = createServer((request, response) => {
    const route = (request.url ?? '/').split('?')[0] ?? '/';

    if (refusedAsForeign(request, response, listeningPort())) return;

    const answer = route === '/settings' && request.method === 'POST' ? settingsWriting(settings) : control?.(route, request.method ?? 'GET');
    if (answer !== undefined) {
      readBody(request)
        .then((body) => answer(body))
        .catch(answerToFailure)
        .then(({ status, body, contentType, cacheControl }) => {
          response.writeHead(status, { 'content-type': contentType ?? 'text/plain; charset=utf-8', 'cache-control': cacheControl ?? 'no-store' }).end(body ?? '');
        });
      return;
    }

    // Starts a run — once at a time (409 while one goes on).
    if (route.endsWith('/run') && request.method === 'POST') {
      const channel = runs?.(route.slice(0, -'/run'.length));
      if (channel === undefined) response.writeHead(404).end('no runner');
      else if (channel.start() === 'running') response.writeHead(409).end('already running');
      else response.writeHead(202).end('started');
      return;
    }

    // Stops the run going on: gently, then forced if asked again (409 when none goes on).
    if (route.endsWith('/stop') && request.method === 'POST') {
      const channel = runs?.(route.slice(0, -'/stop'.length));
      if (channel === undefined) response.writeHead(404).end('no runner');
      else if (channel.stop() === 'idle') response.writeHead(409).end('not running');
      else response.writeHead(202).end('stopping');
      return;
    }

    // Server-sent events: replays the output already written (a late reader), then follows live.
    if (route.endsWith('/run-stream')) {
      const channel = runs?.(route.slice(0, -'/run-stream'.length));
      if (channel === undefined) response.writeHead(404).end('no runner');
      else channel.follow(request, response);
      return;
    }

    const answered = data?.(route);
    if (answered !== undefined) {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(answered);
      return;
    }

    let page: string;

    // Render before writing the head: an analysis failing after a 200 could no longer report it, and the client would
    // get a truncated page without knowing.
    try {
      page = render(route);
    } catch (error) {
      // Most often a half-written file: saying so beats a dropped connection, and the next refresh retries.
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(error instanceof Error ? error.message : String(error));
      return;
    }

    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(withPageMark(page, SERVER_PAGE_MARK));
  });

  listenFrom(server, listening?.port ?? 0, PORT_ATTEMPTS, (port) => {
    if (listening !== undefined && listening.port !== 0 && port !== listening.port) listening.onPortTaken?.(listening.port, port);
    onReady(`http://localhost:${port}/`);
  });

  return server;
}

function readBody(request: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

/** Listens on `port`, else on the next free one, `attempts` times, then where the system says. */
function listenFrom(server: Server, port: number, attempts: number, onListening: (port: number) => void): void {
  // Each attempt removes its own listeners: a failed one's would otherwise fire on the next one's success.
  const listening = (): void => {
    server.off('error', retry);
    const address = server.address();
    onListening(typeof address === 'object' && address !== null ? address.port : port);
  };
  const retry = (error: NodeJS.ErrnoException): void => {
    server.off('listening', listening);
    if (error.code !== 'EADDRINUSE' || port === 0) throw error;
    listenFrom(server, attempts > 1 ? port + 1 : 0, attempts - 1, onListening);
  };
  server.once('error', retry);
  server.once('listening', listening);
  server.listen(port, '127.0.0.1');
}

/** Never fails the command. */
export function openInBrowser(target: string): void {
  const opener =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';

  spawn(opener, [target], {
    stdio: 'ignore',
    detached: true,
    shell: process.platform === 'win32',
  })
    .on('error', () => {
      /* No reachable browser: the printed path is enough. */
    })
    .unref();
}

export const systemBrowser: Browser = {
  open: openInBrowser,
  serve: serveReport,
  locate: locateServer,
  confide: confideProject,
  start: startDetachedServer,
  stop: stopServer,
  free: portIsFree,
  showing: tabShowing,
};
