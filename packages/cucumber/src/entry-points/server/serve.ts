import { spawn } from 'node:child_process';
import { answerToFailure, withFields, type ControlAnswer } from './control-answer';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { RunChannel } from './runs/run-channel';
import { SERVER_PAGE_MARK, withPageMark } from '../../report/shell/served/served-page';
import { ServerClient, type LocatedServer, type UnprovenServer } from './access/server-client';
import { listenFrom } from './server-listening';
import { portIsFree, startDetachedServer } from './server-control';
import { RIGHT_HEADER } from '../../report/shell/served/page-right';
import { LIBRARY_VERSION } from '../../support/library-version';
import { accessRoute } from './access/access-routes';
import { CONTROL_PROTOCOL } from './access/server-proof';
import { withServedApartVerified } from '../../report/shell/served/served-apart';
import { grants, requiredRight } from './access/required-right';
import { ServerAccess, type Right } from './access/server-access';
import type { ProjectLaunch } from '../../workspace/registry/project-launch';

export type { Runner } from './runs/run-channel';

/** What the command needs from the outside world, injected so a test neither opens a browser nor listens on a port. */
export interface Browser {
  readonly open: (target: string) => void;
  /** `render` receives the requested path (`/`, `/analyse`…); a caller with a single view ignores it. */
  readonly serve: (render: (route: string) => string, onReady: (url: string) => void, options?: ServeOptions) => void;
  /** The user's server already listening on a port, proven; a world without one omits it. */
  readonly locate?: (port: number) => Promise<LocatedServer | undefined>;
  /** Confides a project to that server, answering its id there. */
  readonly confide?: (port: number, launch: ProjectLaunch) => Promise<string>;
  /** Starts the one server detached, on that port, its output in `logFile`. */
  readonly start?: (port: number, logFile: string) => Promise<void>;
  /** Stops the server on that port, answering the projects it served. */
  readonly stop?: (port: number) => Promise<ProjectLaunch[] | undefined>;
  /** A ticket of that server, which opens one page with the right to act. */
  readonly ticket?: (port: number) => Promise<string>;
  /** The server on that port that did not prove itself the user's; none for any other program. */
  readonly unproven?: (port: number) => Promise<UnprovenServer | undefined>;
  /** Whether nothing listens on that port. */
  readonly free?: (port: number) => Promise<boolean>;
  /** Whether a tab shows that project on the server at that port, waiting up to `waitMs` for one to say so. */
  readonly showing?: (port: number, id: string, waitMs: number) => Promise<boolean>;
}

/** What the served page may do beyond being read, and where it listens. */
export interface ServeOptions {
  /** The run button of the page at `prefix` (`''` for `/run`, `/projects/<id>` for `/projects/<id>/run`). */
  readonly runs?: (prefix: string) => RunChannel | undefined;
  readonly listening?: Listening;
  /** What lets a request act; without one, nobody holds the right to. */
  readonly access?: ServerAccess;
  readonly version?: string;
  /** Writes one of the user's settings; answers why a value was refused, nothing when written. */
  readonly settings?: (key: string, value: string | undefined) => string | undefined;
  /** The data a page reads at `route`, answered as JSON rather than as a page; none for a page. */
  readonly data?: (route: string) => string | undefined;
  /** The dialogue between the commands and the server (`/__semantic-cucumber/…`): a route it answers, or none. */
  readonly control?: (route: string, method: string, right: Right | undefined) => ((body: string) => ControlAnswer | Promise<ControlAnswer>) | undefined;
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
// Far above any body a page or a command sends, a CI log pasted whole included: only a body sent to harm reaches it.
/**
 * No page of the library has a service worker. One was left by another program that held the port while the server was
 * stopped, and reads all that the pages exchange: the browser asks for it again, and gets one that removes itself.
 */
const LEAVING_SERVICE_WORKER = "self.addEventListener('install', function(){ self.skipWaiting(); });\nself.addEventListener('activate', function(event){ event.waitUntil(self.registration.unregister()); });\n";

export const MAX_BODY_BYTES = 16 * 1024 * 1024;
// A page framed by another site can be clicked through, and its buttons start a run, publish, forget a project.
// The report's own frames load addresses of this server, so the same origin stays allowed.
const DEFENCE_HEADERS = {
  'content-security-policy': "frame-ancestors 'self'",
  'x-frame-options': 'SAMEORIGIN',
  'x-content-type-options': 'nosniff',
} as const;

/**
 * Whether a request that acts (runs the tests, writes a setting) comes from the report itself. Any page open in
 * the browser may send a request to localhost, and a fixed port makes ours easy to aim at; a browser always says
 * where a cross-origin request comes from. A request without `Origin` is not a browser's: its right alone judges it.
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
  { runs, listening, settings, control, data, access = new ServerAccess(), version = LIBRARY_VERSION }: ServeOptions = {},
): Server {
  const listeningPort = (): number => {
    const address = server.address();
    return typeof address === 'object' && address !== null ? address.port : 0;
  };

  const server = createServer((request, response) => {
    for (const [name, value] of Object.entries(DEFENCE_HEADERS)) response.setHeader(name, value);
    try {
      answerRequest(request, response);
    } catch (error) {
      answerUnexpectedFailure(response, error);
    }
  });

  const answerRequest = (request: IncomingMessage, response: ServerResponse): void => {
    const route = (request.url ?? '/').split('?')[0] ?? '/';

    if (refusedAsForeign(request, response, listeningPort())) return;
    if (request.headers['service-worker'] === 'script') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(LEAVING_SERVICE_WORKER);
      return;
    }
    if (!isDecodable(route)) {
      response.writeHead(400).end('malformed address');
      return;
    }

    const method = request.method ?? 'GET';
    const right = access.rightOf(request.headers[RIGHT_HEADER] as string | undefined);
    if (refusedWithoutRight(right, route, request, response)) return;

    const answer =
      accessRoute(route, method, access, { protocol: CONTROL_PROTOCOL, port: listeningPort(), version }) ??
      (route === '/settings' && method === 'POST' ? settingsWriting(settings) : control?.(route, method, right));
    if (answer !== undefined) {
      answerWithBody(request, response, answer);
      return;
    }
    if (answeredAboutRuns(route, request, response, runs)) return;

    const answered = data?.(route);
    if (answered !== undefined) {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(answered);
      return;
    }
    answerPage(route, response, render);
  };

  listenFrom(server, listening?.port ?? 0, PORT_ATTEMPTS, (port) => {
    if (listening !== undefined && listening.port !== 0 && port !== listening.port) listening.onPortTaken?.(listening.port, port);
    onReady(`http://localhost:${port}/`);
  });

  return server;
}

function answerWithBody(request: IncomingMessage, response: ServerResponse, answer: (body: string) => ControlAnswer | Promise<ControlAnswer>): void {
  readBody(request)
    .then((body) => answer(body))
    .catch(answerToFailedExchange)
    .then((answered) => writeAnswer(response, answered))
    .catch((error: unknown) => answerUnexpectedFailure(response, error));
}

function refusedWithoutRight(right: Right | undefined, route: string, request: IncomingMessage, response: ServerResponse): boolean {
  if (grants(right, requiredRight(route, request.method ?? 'GET'))) return false;
  // The body is read and dropped: a client still sending would miss the answer on a closed connection.
  request.resume();
  response.writeHead(401).end('no right to act');
  return true;
}

/** Starts, stops or follows the run of the page at the route's prefix; false for a route about no run. */
function answeredAboutRuns(route: string, request: IncomingMessage, response: ServerResponse, runs: ServeOptions['runs']): boolean {
  // Starts a run — once at a time (409 while one goes on).
  if (route.endsWith('/run') && request.method === 'POST') {
    const channel = runs?.(route.slice(0, -'/run'.length));
    if (channel === undefined) response.writeHead(404).end('no runner');
    else if (channel.start() === 'running') response.writeHead(409).end('already running');
    else response.writeHead(202).end('started');
    return true;
  }
  // Stops the run going on: gently, then forced if asked again (409 when none goes on).
  if (route.endsWith('/stop') && request.method === 'POST') {
    const channel = runs?.(route.slice(0, -'/stop'.length));
    if (channel === undefined) response.writeHead(404).end('no runner');
    else if (channel.stop() === 'idle') response.writeHead(409).end('not running');
    else response.writeHead(202).end('stopping');
    return true;
  }
  // Server-sent events: replays the output already written (a late reader), then follows live.
  if (route.endsWith('/run-stream')) {
    const channel = runs?.(route.slice(0, -'/run-stream'.length));
    if (channel === undefined) response.writeHead(404).end('no runner');
    else channel.follow(request, response);
    return true;
  }
  return false;
}

// Rendered before the head is written: an analysis failing after a 200 could no longer say so, and the client would get
// a truncated page without knowing.
function answerPage(route: string, response: ServerResponse, render: (route: string) => string): void {
  const page = render(route);
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  response.end(withPageMark(withServedApartVerified(page), SERVER_PAGE_MARK));
}

class BodyTooLarge extends Error {}

/**
 * The body as text, refused past `MAX_BODY_BYTES`. The rest of a body too large is read and dropped rather than cut:
 * a client still sending would miss the answer on a closed connection.
 */
function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    request.on('end', () => (size > MAX_BODY_BYTES ? reject(new BodyTooLarge('body too large')) : resolve(Buffer.concat(chunks).toString('utf8'))));
    request.on('error', reject);
    request.on('close', () => {
      if (!request.complete) reject(new Error('request cut short'));
    });
  });
}

function answerToFailedExchange(error: unknown): ControlAnswer {
  return error instanceof BodyTooLarge ? { status: 413, body: error.message } : answerToFailure(error);
}

function answerUnexpectedFailure(response: ServerResponse, error: unknown): void {
  if (response.headersSent) response.end();
  else writeAnswer(response, answerToFailure(error));
}

function writeAnswer(response: ServerResponse, { status, body, contentType, cacheControl }: ControlAnswer): void {
  response.writeHead(status, { 'content-type': contentType ?? 'text/plain; charset=utf-8', 'cache-control': cacheControl ?? 'no-store' }).end(body ?? '');
}

// Every name in an address is decoded on its way: one that does not decode is the address's fault, said once here.
function isDecodable(route: string): boolean {
  try {
    decodeURIComponent(route);
    return true;
  } catch {
    return false;
  }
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

export function networkBrowser(client: ServerClient = new ServerClient()): Browser {
  return {
    open: openInBrowser,
    serve: serveReport,
    locate: (port) => client.locate(port),
    confide: (port, launch) => client.confide(port, launch),
    start: (port, logFile) => startDetachedServer(port, logFile, client),
    stop: (port) => client.stop(port),
    ticket: (port) => client.ticket(port),
    unproven: (port) => client.unprovenAt(port),
    free: portIsFree,
    showing: (port, id, waitMs) => client.tabShowing(port, id, waitMs),
  };
}

export const systemBrowser: Browser = networkBrowser();
