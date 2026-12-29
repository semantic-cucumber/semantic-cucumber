import * as http from 'node:http';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, serveReport, type ServeOptions } from '../../../src/entry-points/server/serve';
import { ServerAccess } from '../../../src/entry-points/server/access/server-access';
import { RIGHT_HEADER } from '../../../src/report/shell/served/page-right';
import { SERVER_PAGE_MARK } from '../../../src/report/shell/served/served-page';

const access = new ServerAccess('the-token');
const WITH_A_RIGHT = { [RIGHT_HEADER]: 'the-token' };
let server: Server | undefined;

afterEach(async () => {
  if (server !== undefined) await new Promise((resolve) => server!.close(resolve));
  server = undefined;
});

function start(render: () => string): Promise<string> {
  return new Promise((resolve) => {
    server = serveReport(render, resolve);
  });
}

describe('serveReport', () => {
  it('serves the page as HTML, without cache', async () => {
    const url = await start(() => '<!doctype html><p>bonjour</p>');

    const response = await fetch(url);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toContain('bonjour');
  });

  // Any web server answers over http: only this mark tells a page that the server's routes are behind it.
  it('marks every page it answers as served by it, at the top of the head', async () => {
    const url = await start(() => '<!doctype html><html><head><title>t</title></head><body></body></html>');

    expect(await (await fetch(url)).text()).toBe(`<!doctype html><html><head>${SERVER_PAGE_MARK}<title>t</title></head><body></body></html>`);
  });

  it('regenerates on every load: a file written once is stale at the next line', async () => {
    let loads = 0;
    const url = await start(() => `chargement ${(loads += 1)}`);

    expect(await (await fetch(url)).text()).toContain('chargement 1');
    expect(await (await fetch(url)).text()).toContain('chargement 2');
  });

  // Most often a half-written file: saying so in the page beats a dropped connection, and the next refresh retries.
  it('shows the analysis error instead of dropping the connection', async () => {
    let broken = true;
    const url = await start(() => {
      if (broken) throw new Error('parenthèse non fermée');
      return 'réparé';
    });

    const failure = await fetch(url);
    expect(failure.status).toBe(500);
    expect(await failure.text()).toContain('parenthèse non fermée');

    broken = false;
    expect(await (await fetch(url)).text()).toContain('réparé');
  });

  it('refuses the sequence declaration POST from another origin, without running it', async () => {
    let declared = 0;
    const url = await new Promise<string>((resolve) => {
      server = serveReport(() => 'page', resolve, { access, control: (route, method) => (route === '/__semantic-cucumber/sequence-trace/back' && method === 'POST' ? () => ((declared += 1), { status: 200 }) : undefined) });
    });
    const address = `${url}__semantic-cucumber/sequence-trace/back`;

    const foreign = await fetch(address, { method: 'POST', headers: { ...WITH_A_RIGHT, origin: 'http://evil.example' } });
    expect(foreign.status).toBe(403);
    expect(declared).toBe(0);

    const own = await fetch(address, { method: 'POST', headers: { ...WITH_A_RIGHT, origin: url.replace(/\/$/, '') } });
    expect(own.status).toBe(200);
    expect(declared).toBe(1);
  });

  it('lets a control answer say how long a browser may keep it, and keeps nothing otherwise', async () => {
    const url = await new Promise<string>((resolve) => {
      server = serveReport(() => 'page', resolve, {
        control: (route) => (route === '/__semantic-cucumber/kept' ? () => ({ status: 200, body: 'x', cacheControl: 'public, max-age=60' }) : route === '/__semantic-cucumber/fresh' ? () => ({ status: 200 }) : undefined),
      });
    });

    expect((await fetch(`${url}__semantic-cucumber/kept`)).headers.get('cache-control')).toBe('public, max-age=60');
    expect((await fetch(`${url}__semantic-cucumber/fresh`)).headers.get('cache-control')).toBe('no-store');
  });

  // A page reading a model with `r.json()` fails on the mark of a page, and says nothing.
  it('serves a data address as JSON, without the mark of a page', async () => {
    const url = await new Promise<string>((resolve) => {
      server = serveReport(() => '<!doctype html><p>page</p>', resolve, { data: (route) => (route === '/model/0' ? '{"project":"orders"}' : undefined) });
    });

    const data = await fetch(new URL('/model/0', url));
    const page = await fetch(url);

    expect(data.headers.get('content-type')).toContain('application/json');
    expect(await data.json()).toEqual({ project: 'orders' });
    expect(page.headers.get('content-type')).toContain('text/html');
  });

  it('takes a free port, without imposing one', async () => {
    expect(await start(() => 'ok')).toMatch(/^http:\/\/localhost:\d+\/$/);
  });

  describe('a control route whose handler fails', () => {
    const failing = (fail: () => never | Promise<never>) =>
      new Promise<string>((resolve) => {
        server = serveReport(() => 'page', resolve, {
          access,
          control: (route) => (route === '/__semantic-cucumber/failing' ? () => fail() : route === '/__semantic-cucumber/alive' ? () => ({ status: 200, body: 'alive' }) : undefined),
        });
      });

    it.each([
      { how: 'throwing', fail: (): never => { throw new Error('the registry is unreadable'); } },
      { how: 'rejecting', fail: (): Promise<never> => Promise.reject(new Error('the registry is unreadable')) },
    ])('answers 500 with the reason when it fails by $how, and the server still answers', async ({ fail }) => {
      const url = await failing(fail);

      const response = await fetch(`${url}__semantic-cucumber/failing`, { method: 'POST', headers: WITH_A_RIGHT, body: '{}' });

      expect(response.status).toBe(500);
      expect(await response.text()).toBe('the registry is unreadable');
      expect(await (await fetch(`${url}__semantic-cucumber/alive`)).text()).toBe('alive');
    });
  });

  // Any page the developer opens may point an image at the server: a request it cannot handle must not end it.
  describe('a request it cannot handle', () => {
    const throwing = (reason: string): never => {
      throw new Error(reason);
    };
    const recordingControl = (handed: string[]): ServeOptions['control'] => (route) =>
      route === '/__semantic-cucumber/settings-like' ? (body) => (handed.push(body), { status: 200 }) : undefined;
    const serving = (options: ServeOptions) =>
      new Promise<string>((resolve) => {
        server = serveReport(() => 'page', resolve, { access, ...options });
      });

    it('answers 400 to an address that does not decode, and still answers', async () => {
      const url = await serving({ data: (route) => (decodeURIComponent(route).endsWith('/holes') ? '{}' : undefined) });

      expect((await fetch(`${url}applications/%ZZ/holes`)).status).toBe(400);
      expect(await (await fetch(url)).text()).toContain('page');
    });

    it.each([
      { route: 'applications/shop/holes', options: { data: (asked: string) => (asked === '/' ? undefined : throwing('the model is unreadable')) } },
      { route: 'projects/shop/run-stream', options: { runs: () => throwing('the registry is unreadable') } },
    ])('answers 500 when reading $route fails, and still answers', async ({ route, options }) => {
      const url = await serving(options);

      expect((await fetch(`${url}${route}`, { headers: WITH_A_RIGHT })).status).toBe(500);
      expect(await (await fetch(url)).text()).toContain('page');
    });

    it('answers 413 to a body past the size it reads, without handing it on', async () => {
      const handed: string[] = [];
      const url = await serving({ control: recordingControl(handed) });

      const tooLarge = await fetch(`${url}__semantic-cucumber/settings-like`, { method: 'POST', headers: WITH_A_RIGHT, body: 'x'.repeat(MAX_BODY_BYTES + 1) });
      const largest = await fetch(`${url}__semantic-cucumber/settings-like`, { method: 'POST', headers: WITH_A_RIGHT, body: 'x'.repeat(MAX_BODY_BYTES) });

      expect([tooLarge.status, largest.status, handed.map((body) => body.length)]).toEqual([413, 200, [MAX_BODY_BYTES]]);
    });

    it('hands nothing on when the body is cut short, and still answers', async () => {
      const handed: string[] = [];
      const url = await serving({ control: recordingControl(handed) });

      await new Promise<void>((resolve) => {
        const request = http.request(`${url}__semantic-cucumber/settings-like`, { method: 'POST', headers: { ...WITH_A_RIGHT, 'content-length': '1000' } });
        request.on('error', () => resolve());
        request.write('x'.repeat(10), () => setTimeout(() => (request.destroy(), resolve()), 50));
      });

      expect(await (await fetch(url)).text()).toContain('page');
      expect(handed).toEqual([]);
    });
  });

  it('refuses to be framed by another site and to have its answers sniffed, whatever it answers', async () => {
    const url = await new Promise<string>((resolve) => {
      server = serveReport(() => 'page', resolve, { access, control: (route) => (route === '/__semantic-cucumber/settings' ? () => ({ status: 200, body: '{}' }) : undefined) });
    });

    const answers = await Promise.all([
      fetch(url),
      fetch(`${url}__semantic-cucumber/settings`),
      fetch(`${url}projects/shop/run`, { method: 'POST', headers: WITH_A_RIGHT }),
      fetch(`${url}projects/shop/run`, { method: 'POST', headers: { ...WITH_A_RIGHT, origin: 'http://evil.example' } }),
    ]);

    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 404, 403]);
    for (const answer of answers) {
      expect(answer.headers.get('content-security-policy')).toBe("frame-ancestors 'self'");
      expect(answer.headers.get('x-frame-options')).toBe('SAMEORIGIN');
      expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });
});
