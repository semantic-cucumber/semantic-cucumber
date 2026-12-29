// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { BRIDGE_NAME } from '../../../../src/report/shell/navigation/page-bridge';
import { PAGE_KEY_NAME, RIGHT_HEADER } from '../../../../src/report/shell/served/page-right';
import { postJsonUnasked, serverReading, serverRequest } from '../../../../src/report/shell/served/server-request';
import { openServerText } from '../../../../src/report/shell/served/server-text';

const sent: RequestInit[] = [];
let answer: Response;

beforeEach(() => {
  sent.length = 0;
  answer = new Response('ok');
  vi.stubGlobal('fetch', async (_address: string, request: RequestInit) => (sent.push(request), answer));
  (window as unknown as Record<string, unknown>)[BRIDGE_NAME] = { locale: 'en', catalogs: CATALOGS, createTranslator, actions: {} };
});

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('a request of a page to its server', () => {
  it('carries the key the page holds, read at each request, beside its own headers', async () => {
    localStorage.setItem(PAGE_KEY_NAME, 'first');
    await serverRequest('/run', { method: 'POST', headers: { 'content-type': 'application/json' } });
    localStorage.setItem(PAGE_KEY_NAME, 'second');
    await serverRequest('/run', { method: 'POST' });

    expect(sent.map(({ headers }) => headers)).toEqual([{ 'content-type': 'application/json', [RIGHT_HEADER]: 'first' }, { [RIGHT_HEADER]: 'second' }]);
  });

  it('says once how to get a page that can act, when the server refuses it the right to', async () => {
    answer = new Response('', { status: 401 });

    await serverRequest('/run', { method: 'POST' });
    await serverRequest('/run', { method: 'POST' });

    const notices = document.querySelectorAll('[role=alert]');
    expect(notices).toHaveLength(1);
    expect(notices[0]!.textContent).toContain('semantic-cucumber report');
  });

  it('says nothing of what the page asked by itself', async () => {
    answer = new Response('', { status: 401 });

    await serverReading('/__semantic-cucumber/history-backfill/orders');
    await postJsonUnasked('/__semantic-cucumber/hub/news', {});

    expect(document.querySelectorAll('[role=alert]')).toHaveLength(0);
  });
});

describe('the pages of the report', () => {
  it('call their server through the one function that carries their right', () => {
    const pages = path.resolve('packages/cucumber/src/report');
    const callers = (fs.readdirSync(pages, { recursive: true }) as string[]).filter((file) => /\.tsx?$/.test(file) && /\bfetch\(|new EventSource\(/.test(fs.readFileSync(path.join(pages, file), 'utf8')));

    expect(callers.sort()).toEqual(['shell/served/opening-page.ts', 'shell/served/presence-script.ts', 'shell/served/server-request.ts']);
  });
});

describe('a text of the server opened in a tab of its own', () => {
  it('is read with the right of the page, then shown', async () => {
    answer = new Response('the log of the environment');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:the-log' }));
    const shown: string[] = [];

    await openServerText('/log', (url) => shown.push(url));

    expect(shown).toEqual(['blob:the-log']);
  });

  it('opens nothing when the server refuses it', async () => {
    answer = new Response('', { status: 401 });
    const shown: string[] = [];

    await openServerText('/log', (url) => shown.push(url));

    expect(shown).toEqual([]);
  });
});
