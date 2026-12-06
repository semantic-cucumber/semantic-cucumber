import type { Frame, Request } from '@playwright/test';
import { declaredMountPoints, resolvedMount } from '@semantic-cucumber/system/internal';

export interface CallEvents {
  mainFrame(): Frame;
  url(): string;
  on(event: 'request' | 'requestfinished' | 'requestfailed', listener: (request: Request) => void): unknown;
  on(event: 'framenavigated', listener: (frame: Frame) => void): unknown;
}

export interface PageCallsOptions {
  readonly now?: () => number;
  readonly pause?: (ms: number) => Promise<void>;
  /** The addresses of the application besides the page shown, when known: a service of others then holds nothing. */
  readonly applicationOrigins?: () => readonly string[] | undefined;
}

const POLL_MS = 25;
// What a page renders or writes from: its document, its code and its calls. An image, a font or a style sheet is not
// waited for, and must not be: the browser ends without a word the load of one the page removed, which would hold every
// later wait to its ceiling. A stream of server-sent events never ends.
const HOLDING_THE_PAGE = new Set(['document', 'script', 'xhr', 'fetch']);

/**
 * The calls of a page under way, to wait until it settles: a page that renders after its calls has shown what it
 * shows once none is under way for a while. Playwright's `networkidle` asks half a second of quiet, paid at every
 * gesture after an opening.
 */
export class PageCalls {
  private readonly inFlight = new Set<Request>();
  private lastMove: number;
  // The document the main frame asked for, until it commits: Chromium then drops what the old one still had under way.
  private awaitedDocument: Request | undefined;

  private readonly now: () => number;
  private readonly pause: (ms: number) => Promise<void>;
  private readonly applicationOrigins: () => readonly string[] | undefined;

  constructor(options: PageCallsOptions = {}) {
    this.now = options.now ?? Date.now;
    this.pause = options.pause ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.applicationOrigins = options.applicationOrigins ?? (() => undefined);
    this.lastMove = this.now();
  }

  follow(page: CallEvents): void {
    const isMainDocument = (request: Request): boolean => request.isNavigationRequest() && request.frame() === page.mainFrame();
    page.on('request', (request) => {
      if (isMainDocument(request)) this.awaitedDocument = request;
      if (HOLDING_THE_PAGE.has(request.resourceType()) && (isMainDocument(request) || this.ofTheApplication(request.url(), page.url())))
        this.moved(() => this.inFlight.add(request));
    });
    // A navigation that ends before its commit replaced nothing (a download, a 204): the next change of address keeps all.
    const ended = (request: Request) => {
      if (request === this.awaitedDocument) this.awaitedDocument = undefined;
      this.moved(() => this.inFlight.delete(request));
    };
    page.on('requestfinished', ended);
    page.on('requestfailed', ended);
    page.on('framenavigated', (frame) => {
      const document = this.awaitedDocument;
      if (frame !== page.mainFrame() || document === undefined) return;
      this.awaitedDocument = undefined;
      this.moved(() => this.keepOnly(document));
    });
  }

  private keepOnly(document: Request): void {
    for (const request of this.inFlight) if (request !== document) this.inFlight.delete(request);
  }

  // Not told the application's origins, as under interception where any host may be the application's: all count.
  private ofTheApplication(url: string, shown: string): boolean {
    const applicationOrigins = this.applicationOrigins();
    if (applicationOrigins === undefined) return true;
    const origin = originOf(url);
    return origin === originOf(shown) || applicationOrigins.some((application) => originOf(application) === origin);
  }

  /** Once no call is under way for `quietMs`, or at `timeoutMs`: a page that keeps calling never settles. */
  async settled(quietMs: number, timeoutMs: number): Promise<void> {
    const deadline = this.now() + timeoutMs;
    while (this.now() < deadline) {
      if (this.inFlight.size === 0 && this.now() - this.lastMove >= quietMs) return;
      await this.pause(POLL_MS);
    }
  }

  private moved(change: () => unknown): void {
    change();
    this.lastMove = this.now();
  }
}

function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/** Unknown until the mock server is told: intercepted in the browser, any host may be the application's. */
export function applicationOrigins(appUrl: string, mockBaseUrls: readonly string[] | undefined): readonly string[] | undefined {
  if (mockBaseUrls === undefined) return undefined;
  // Read at each wait: the mount points are declared when the project's semantics load, after the client is built.
  const mounted = Object.values(declaredMountPoints()).flatMap((at) => resolvedMount(at).server ?? []);
  return [appUrl, ...mockBaseUrls, ...mounted];
}
