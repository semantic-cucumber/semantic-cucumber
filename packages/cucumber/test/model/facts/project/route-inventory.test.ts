import nodeFs, * as fs from 'node:fs';
import * as http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { declaredRoutesOf, declaredRoutesSourceOf, fetchServedRoutes, httpRoutesFrom, routeSourceNotice, routesAreLookedFor, routesSourceOf, servedRoutesNotice } from '../../../../src/model/facts/project/route-inventory';

function filesReadDuring(action: () => void): string[] {
  const reading = vi.spyOn(nodeFs, 'readFileSync');
  syncBuiltinESMExports();
  try {
    action();
    return reading.mock.calls.map(([file]) => path.basename(String(file)));
  } finally {
    reading.mockRestore();
    syncBuiltinESMExports();
  }
}

describe('the route inventory', () => {
  it('has no route coverage when the service declares no routes file', () => {
    expect(httpRoutesFrom(path.join(os.tmpdir(), 'nowhere', 'routes.ts'))).toBeUndefined();
  });

  it('has no route coverage when the routes file gives no route', () => {
    const handWritten = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'routes-')), 'routes.ts');
    fs.writeFileSync(handWritten, "if (method === 'POST' && path === '/customers') return register(request);\n");

    expect(httpRoutesFrom(handWritten)).toBeUndefined();
  });

  it('reads the routes of an OpenAPI document written in YAML', () => {
    const source = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-')), 'openapi.yaml');
    fs.writeFileSync(
      source,
      ['openapi: 3.0.3', 'info:', '  title: Orders', '  version: 1.0.0', 'paths:', '  /orders:', '    get:', '      responses: {}', '  /orders/{id}/cancel:', '    post:', '      responses: {}', ''].join('\n'),
    );

    expect(httpRoutesFrom(source)?.routes).toEqual([
      { method: 'GET', path: '/orders' },
      { method: 'POST', path: '/orders/{id}/cancel' },
    ]);
  });

  it('reads the paths an OpenAPI document keeps in other files, each reference from the file that writes it', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-'));
    const write = (name: string, lines: readonly string[]) => {
      fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      fs.writeFileSync(path.join(folder, name), lines.join('\n'));
    };
    write('openapi.yaml', ['openapi: 3.0.3', 'paths:', '  /orders:', '    $ref: ./paths/orders.yaml', '  /refunds:', "    $ref: 'paths/refunds.json#/all'", '  /gone:', '    $ref: ./paths/gone.yaml', '']);
    write('paths/orders.yaml', ['$ref: ../shared/order-paths.yaml#/collection', '']);
    write('shared/order-paths.yaml', ['collection:', '  get: {}', '']);
    write('paths/refunds.json', [JSON.stringify({ all: { post: {} } })]);

    expect(httpRoutesFrom(path.join(folder, 'openapi.yaml'))?.routes).toEqual([
      { method: 'GET', path: '/orders' },
      { method: 'POST', path: '/refunds' },
    ]);
  });

  it('refuses a file an OpenAPI document refers to when it is not valid YAML, rather than lose its routes in silence', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-'));
    const source = path.join(folder, 'openapi.yaml');
    fs.writeFileSync(source, JSON.stringify({ openapi: '3.0.3', paths: { '/orders': { get: {} }, '/refunds': { $ref: './refunds.yaml' } } }));
    fs.writeFileSync(path.join(folder, 'refunds.yaml'), 'get: [\n');

    expect(() => httpRoutesFrom(source)).toThrow(`${path.join(folder, 'refunds.yaml')} is not valid YAML.`);
  });

  it('opens a file once, however many paths refer to it, one that is missing included', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-'));
    const source = path.join(folder, 'openapi.yaml');
    const paths = { '/orders': './all.yaml#/orders', '/refunds': './all.yaml#/refunds', '/gone': './gone.yaml#/a', '/lost': './gone.yaml#/b' };
    fs.writeFileSync(source, JSON.stringify({ openapi: '3.0.3', paths: Object.fromEntries(Object.entries(paths).map(([route, $ref]) => [route, { $ref }])) }));
    fs.writeFileSync(path.join(folder, 'all.yaml'), ['orders:', '  get: {}', 'refunds:', '  post: {}', ''].join('\n'));

    const read = filesReadDuring(() => httpRoutesFrom(source));

    expect(read.filter((file) => file !== 'openapi.yaml')).toEqual(['all.yaml', 'gone.yaml']);
  });

  it('reads an OpenAPI document by its content, whatever its file is called', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-'));
    const yaml = path.join(folder, 'api-docs');
    fs.writeFileSync(yaml, ['swagger: "2.0"', 'basePath: /v1', 'paths:', '  /orders:', '    get: {}', ''].join('\n'));
    const json = path.join(folder, 'spec.txt');
    fs.writeFileSync(json, JSON.stringify({ openapi: '3.0.3', paths: { '/orders': { delete: {} } } }));

    expect(httpRoutesFrom(yaml)?.routes).toEqual([{ method: 'GET', path: '/v1/orders' }]);
    expect(httpRoutesFrom(json)?.routes).toEqual([{ method: 'DELETE', path: '/orders' }]);
  });

  it('looks for the tsoa routes at the root of the project, not under the folder of its integration tests', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
    fs.writeFileSync(path.join(project, 'package.json'), '{}');
    const root = path.join(project, 'test', 'integration');
    fs.mkdirSync(root, { recursive: true });

    expect(routesSourceOf(project, root)).toBe(path.join(project, 'src/routes.ts'));
  });

  describe('when the project declares no inventory', () => {
    const projectWith = (files: Record<string, string>): { project: string; root: string } => {
      const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
      fs.writeFileSync(path.join(project, 'package.json'), '{}');
      for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true });
        fs.writeFileSync(path.join(project, name), content);
      }
      const root = path.join(project, 'test', 'integration');
      fs.mkdirSync(root, { recursive: true });
      return { project, root };
    };
    const openApi = 'openapi: 3.0.3\npaths:\n  /orders:\n    get: {}\n';
    const tsoaRouter = "app.get('/orders', ...handlers);\napp.post('/orders/hidden', ...handlers);\n";

    // Found, a front's openapi.json is the back's contract: the routes the front would show as its own are not.
    it('declares none, though it finds one under a usual name', () => {
      const { project } = projectWith({ 'openapi.yaml': openApi });

      expect(declaredRoutesSourceOf(project)).toBeUndefined();
    });

    it('finds an OpenAPI document under one of its usual names', () => {
      const { project, root } = projectWith({ 'openapi.yaml': openApi });

      expect(routesSourceOf(project, root)).toBe(path.join(project, 'openapi.yaml'));
    });

    it('prefers the router to an OpenAPI document, which may leave routes out', () => {
      const { project, root } = projectWith({ 'swagger.json': JSON.stringify({ swagger: '2.0', paths: { '/orders': { get: {} } } }), 'src/routes.ts': tsoaRouter });

      expect(routesSourceOf(project, root)).toBe(path.join(project, 'src/routes.ts'));
    });

    it("reads for the server the API a project declares, under the suite its configuration names, as `run` reads it", () => {
      const { project } = projectWith({ 'src/routes.ts': tsoaRouter, 'semantic-cucumber.json': JSON.stringify({ root: 'test/integration' }) });

      expect(declaredRoutesOf(project)).toEqual([
        { method: 'GET', path: '/orders' },
        { method: 'POST', path: '/orders/hidden' },
      ]);
      expect(declaredRoutesOf(projectWith({}).project)).toBeUndefined();
    });

    it('passes over a routes.ts it cannot read for an OpenAPI document that gives routes', () => {
      const { project, root } = projectWith({ 'src/routes.ts': "if (method === 'POST') return register(request);\n", 'docs/openapi.yml': openApi });

      expect(routesSourceOf(project, root)).toBe(path.join(project, 'docs/openapi.yml'));
    });

    it('keeps a found file that gives no route, so that it can be named', () => {
      const { project, root } = projectWith({ 'src/routes.ts': "if (method === 'POST') return register(request);\n" });

      expect(routesSourceOf(project, root)).toBe(path.join(project, 'src/routes.ts'));
    });
  });

  describe('is looked for', () => {
    it('never for a front that names none: some file of its screen would be read as a router', () => {
      expect(routesAreLookedFor({ front: true, declared: false })).toBe(false);
    });

    it('for a front that names one, and for a back whether it names one or not', () => {
      expect([routesAreLookedFor({ front: true, declared: true }), routesAreLookedFor({ front: false, declared: false }), routesAreLookedFor({ front: false, declared: true })]).toEqual([true, true, true]);
    });
  });

  describe('says where the route inventory comes from', () => {
    const translate = createTranslator(CATALOGS.en, 'en');
    const folder = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'routes-'));

    it('names the file, its format and how many routes it gives', () => {
      const router = path.join(folder(), 'routes.ts');
      fs.writeFileSync(router, "app.get('/orders', ...handlers);\napp.post('/orders', ...handlers);\napp.delete('/orders/:id', ...handlers);\n");

      expect(routeSourceNotice(router, 'src/routes.ts', translate)).toBe('HTTP routes: 3, read from src/routes.ts (tsoa).');
    });

    it('names an OpenAPI document as such', () => {
      const document = path.join(folder(), 'openapi.yaml');
      fs.writeFileSync(document, 'openapi: 3.0.3\npaths:\n  /orders:\n    get: {}\n');

      expect(routeSourceNotice(document, 'openapi.yaml', translate)).toBe('HTTP routes: 1, read from openapi.yaml (OpenAPI).');
    });

    it('says how to give the inventory when there is none', () => {
      const missing = path.join(folder(), 'routes.ts');

      expect(routeSourceNotice(missing, 'src/routes.ts', translate)).toBe(
        'HTTP route coverage unavailable: no route inventory found. Declare "httpRoutes" in semantic-cucumber.json: a tsoa routes.ts, an OpenAPI document (JSON or YAML), or the URL where the application serves it.',
      );
    });

    it('says a file that gives no route was read', () => {
      const handWritten = path.join(folder(), 'routes.ts');
      fs.writeFileSync(handWritten, "if (method === 'POST') return register(request);\n");

      expect(routeSourceNotice(handWritten, 'src/routes.ts', translate)).toBe(translate('run.routesUnread', { source: 'src/routes.ts' }));
    });
  });

  it('reads the inventory a project declares in semantic-cucumber.json, the option first, else the tsoa default', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
    const root = path.join(project, 'test');

    expect(routesSourceOf(project, root)).toBe(path.join(root, 'src/routes.ts'));
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ httpRoutes: 'openapi.json' }));
    expect(routesSourceOf(project, root)).toBe(path.join(project, 'openapi.json'));
    expect(routesSourceOf(project, root, 'elsewhere.json')).toBe(path.resolve('elsewhere.json'));
  });

  it('declares the inventory semantic-cucumber.json or the option names, and that one only', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ httpRoutes: 'openapi.json' }));

    expect(declaredRoutesSourceOf(project)).toBe(path.join(project, 'openapi.json'));
    expect(declaredRoutesSourceOf(project, 'elsewhere.json')).toBe(path.resolve('elsewhere.json'));
  });

  describe('served by the application at a URL', () => {
    const translate = createTranslator(CATALOGS.en, 'en');
    const document = 'openapi: 3.0.3\npaths:\n  /orders:\n    get: {}\n';

    const startServer = async (answer: http.RequestListener): Promise<{ urlOf: (path: string) => string; close: () => Promise<void> }> => {
      const server = http.createServer(answer);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address() as AddressInfo;
      return { urlOf: (path) => `http://127.0.0.1:${port}${path}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
    };
    const serving = async (status: number, body: string): Promise<{ url: string; close: () => Promise<void> }> => {
      const { urlOf, close } = await startServer((_request, response) => response.writeHead(status).end(body));
      return { url: urlOf('/v3/api-docs'), close };
    };
    const servingBehindARedirection = () =>
      startServer((request, response) =>
        request.url === '/docs' ? response.writeHead(302, { location: '/api/openapi.yaml?token=a-secret' }).end() : response.end(`servers:\n  - url: ./v1\n${document}`),
      );
    const projectDeclaring = (url: string): { project: string; root: string } => {
      const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
      fs.writeFileSync(path.join(project, 'package.json'), '{}');
      fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ httpRoutes: url }));
      const root = path.join(project, 'test', 'integration');
      fs.mkdirSync(root, { recursive: true });
      return { project, root };
    };

    it('reads the routes the running application serves, and keeps them for when it is stopped', async () => {
      const application = await serving(200, document);
      const { project, root } = projectDeclaring(application.url);

      const outcome = await fetchServedRoutes(project);
      await application.close();

      expect(outcome).toEqual({ status: 'read', url: application.url, routes: 1 });
      expect(httpRoutesFrom(routesSourceOf(project, root))?.routes).toEqual([{ method: 'GET', path: '/orders' }]);
    });

    it.each([
      ['at the URL declared', '/api/openapi.yaml'],
      ['once redirections are followed', '/docs'],
    ])('reads a relative server from where the document was found, %s', async (_, declared) => {
      const application = await servingBehindARedirection();
      const { project, root } = projectDeclaring(application.urlOf(declared));

      await fetchServedRoutes(project);
      await application.close();

      expect(httpRoutesFrom(routesSourceOf(project, root))?.routes).toEqual([{ method: 'GET', path: '/api/v1/orders' }]);
    });

    it('keeps nothing of the query a redirection adds, which may hold a token', async () => {
      const application = await servingBehindARedirection();
      const { project, root } = projectDeclaring(application.urlOf('/docs'));

      await fetchServedRoutes(project);
      await application.close();

      expect(fs.readFileSync(routesSourceOf(project, root), 'utf8')).not.toContain('a-secret');
    });

    it('names the URL as the source of the routes', async () => {
      const application = await serving(200, document);
      const { project, root } = projectDeclaring(application.url);
      await fetchServedRoutes(project);
      await application.close();
      const source = routesSourceOf(project, root);

      expect(routeSourceNotice(source, 'reports/whatever', translate)).toBe(`HTTP routes: 1, read from ${application.url} (OpenAPI).`);
    });

    it('says the routes have not been read yet before any run', () => {
      const { project, root } = projectDeclaring('http://127.0.0.1:9/v3/api-docs');
      const source = routesSourceOf(project, root);

      expect(routeSourceNotice(source, 'reports/whatever', translate)).toBe(
        'HTTP route coverage unavailable: the routes are read from the URL in "httpRoutes" while the application runs, and no run has read them yet.',
      );
    });

    it('says why the routes could not be read, and keeps those of the last run', async () => {
      const first = await serving(200, document);
      const { project, root } = projectDeclaring(first.url);
      await fetchServedRoutes(project);
      await first.close();
      const broken = await serving(404, 'Not Found');
      fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ httpRoutes: broken.url }));

      const outcome = await fetchServedRoutes(project);
      await broken.close();

      expect(outcome).toEqual({ status: 'failed', url: broken.url, reason: 'HTTP 404', kept: true });
      expect(servedRoutesNotice(outcome, translate)).toBe(`${broken.url}: the routes could not be read (HTTP 404). The routes read by the last run are kept.`);
      expect(httpRoutesFrom(routesSourceOf(project, root))?.routes).toEqual([{ method: 'GET', path: '/orders' }]);
    });

    it('does nothing when the inventory is not a URL', async () => {
      const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));

      expect(await fetchServedRoutes(project)).toEqual({ status: 'none' });
    });
  });
});
