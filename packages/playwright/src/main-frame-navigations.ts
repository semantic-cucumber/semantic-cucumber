import type { Frame, Request } from '@playwright/test';

export interface NavigationEvents {
  mainFrame(): Frame;
  on(event: 'request' | 'requestfinished' | 'requestfailed', listener: (request: Request) => void): unknown;
}

/** The document requests of the main frame still under way: a redirect chain is one of them at every hop. */
export class MainFrameNavigations {
  private readonly inFlight = new Set<Request>();
  private waiters: (() => void)[] = [];

  follow(page: NavigationEvents): void {
    const isMainDocument = (request: Request): boolean => request.isNavigationRequest() && request.frame() === page.mainFrame();
    page.on('request', (request) => {
      if (isMainDocument(request)) this.inFlight.add(request);
    });
    page.on('requestfinished', (request) => this.settle(request));
    page.on('requestfailed', (request) => this.settle(request));
  }

  untilNoneInFlight(): Promise<void> {
    if (this.inFlight.size === 0) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private settle(request: Request): void {
    if (!this.inFlight.delete(request) || this.inFlight.size > 0) return;
    const waiters = this.waiters;
    this.waiters = [];
    for (const wake of waiters) wake();
  }
}
