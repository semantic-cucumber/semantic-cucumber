import { EventEmitter } from 'node:events';
import type { Frame, Request } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { MainFrameNavigations } from '../src/main-frame-navigations';

const mainFrame = {} as Frame;
const childFrame = {} as Frame;

function requestOf(frame: Frame, isDocument: boolean): Request {
  return { frame: () => frame, isNavigationRequest: () => isDocument } as unknown as Request;
}

function followedPage() {
  const page = Object.assign(new EventEmitter(), { mainFrame: () => mainFrame });
  const navigations = new MainFrameNavigations();
  navigations.follow(page);
  return { page, navigations };
}

async function isSettled(wait: Promise<void>): Promise<boolean> {
  return Promise.race([wait.then(() => true), new Promise<boolean>((resolve) => setImmediate(() => resolve(false)))]);
}

describe('the navigations of the main frame', () => {
  it('lets a page with no document request under way be touched at once', async () => {
    const { navigations } = followedPage();

    expect(await isSettled(navigations.untilNoneInFlight())).toBe(true);
  });

  it('holds until every hop of a redirect chain has finished', async () => {
    const { page, navigations } = followedPage();
    const firstHop = requestOf(mainFrame, true);
    const secondHop = requestOf(mainFrame, true);
    page.emit('request', firstHop);
    page.emit('request', secondHop);
    const wait = navigations.untilNoneInFlight();

    page.emit('requestfinished', firstHop);
    expect(await isSettled(wait)).toBe(false);

    page.emit('requestfailed', secondHop);
    expect(await isSettled(wait)).toBe(true);
  });

  it('ignores the requests of a frame inside the page and the resources of the document', async () => {
    const { page, navigations } = followedPage();
    page.emit('request', requestOf(childFrame, true));
    page.emit('request', requestOf(mainFrame, false));

    expect(await isSettled(navigations.untilNoneInFlight())).toBe(true);
  });
});
