import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverAccessFile } from '../../../src/configuration/user/registry-location';
import { main } from '../../../src/entry-points/cli/main';
import { accessRoute } from '../../../src/entry-points/server/access/access-routes';
import { CONTROL_ROUTE } from '../../../src/entry-points/server/access/control-route';
import { ServerAccess } from '../../../src/entry-points/server/access/server-access';
import { writeServerAccess } from '../../../src/entry-points/server/access/server-access-file';
import { CONTROL_PROTOCOL } from '../../../src/entry-points/server/access/server-proof';
import type { Browser } from '../../../src/entry-points/server/serve';
import { writeRunFile } from '../../../src/model/facts/run/run-file';
import { PACKAGE_ROOT } from '../../package-paths';
import { projectWithCucumber } from './codemod/cucumber-installation';

let home: string;
let project: string;
const servers: http.Server[] = [];

function write(relative: string, content: string): string {
  const file = path.join(project, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

interface Played {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  readonly opened: readonly string[];
  readonly served: readonly { readonly page: string; readonly port: number | undefined }[];
}

async function played(...argv: string[]): Promise<Played> {
  const out: string[] = [];
  const err: string[] = [];
  const opened: string[] = [];
  const served: { page: string; port: number | undefined }[] = [];
  const browser: Browser = {
    open: (target) => void opened.push(target),
    serve: (render, onReady, options) => {
      served.push({ page: render('/'), port: options?.listening?.port });
      onReady('http://localhost:4242/');
    },
  };
  const code = await main(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, browser);
  return { code, out: out.join('\n'), err: err.join('\n'), opened, served };
}

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'what-a-command-shows-')));
  project = path.join(home, 'shop');
  write('package.json', JSON.stringify({ name: 'shop' }));
  vi.spyOn(process, 'cwd').mockReturnValue(project);
  vi.stubEnv('HOME', home);
  vi.stubEnv('XDG_STATE_HOME', undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(home, { recursive: true, force: true });
});

describe('semantic-cucumber report, served', () => {
  beforeEach(() => {
    write('features/order.feature', 'Feature: Order\n\n  Scenario: An order is placed\n    Given a step\n');
  });

  it('opens on the last run with --execution, on the home without it', async () => {
    writeRunFile(write('reports/semantic-exec.json', ''), [{ feature: 'features/order.feature', scenario: 'An order is placed', line: 3, status: 'passed', durationMs: 7 }]);

    expect((await played('report')).out).toMatch(/\/projects\/shop\/home\s/);
    expect((await played('report', '--execution')).out).toMatch(/\/projects\/shop\/execution\s/);
  });

  it('listens on the port --port gives', async () => {
    expect((await played('report', '--port', '4300')).served.map(({ port }) => port)).toEqual([4300]);
  });

  it('refuses a port no user may listen on, and serves nothing', async () => {
    expect(await played('report', '--port', '80')).toMatchObject({ code: 2, err: expect.stringContaining('80'), served: [] });
  });
});

describe('semantic-cucumber serve', () => {
  it('serves the page it names, from the folder --root gives', async () => {
    write('nightly/page.html', '<p>the nightly report</p>');

    expect(await played('serve', 'page.html')).toMatchObject({ code: 2, served: [] });
    expect((await played('serve', 'page.html', '--root', path.join(project, 'nightly'))).served.map(({ page }) => page)).toEqual(['<p>the nightly report</p>']);
  });

  it('opens the page in the browser with --open alone', async () => {
    write('page.html', '<p>report</p>');

    expect((await played('serve', 'page.html')).opened).toEqual([]);
    expect((await played('serve', 'page.html', '--open')).opened).toEqual(['http://localhost:4242/']);
  });

  it('refuses a line that names no page', async () => {
    expect(await played('serve')).toMatchObject({ code: 2, served: [] });
  });
});

describe('semantic-cucumber link', () => {
  const modelOf = (service: string): string => path.join(PACKAGE_ROOT, 'test/report/invariants/models', `demo-shop-${service}.model.json`);

  it('prints the event that goes from a service to another as JSON, and as a line to read with --pretty', async () => {
    const asJson = await played('link', modelOf('orders'), modelOf('shipping'));
    const asText = await played('link', modelOf('orders'), modelOf('shipping'), '--pretty');

    expect(JSON.parse(asJson.out)).toEqual([expect.objectContaining({ eventId: 'OrderCancelled', fromService: '@demo-shop/orders', toService: '@demo-shop/shipping' })]);
    expect(asText.out).toMatch(/^@demo-shop\/orders —\[OrderCancelled\]→ @demo-shop\/shipping \(\d+ scenarios?\)$/);
  });

  it('refuses a single model: a link has two ends', async () => {
    expect((await played('link', modelOf('orders'))).code).toBe(2);
  });
});

describe('semantic-cucumber types', () => {
  it('writes the types of the suite --root gives', async () => {
    write('orders/semantics/init.ts', "import { Actors, initSemantics } from '@semantic-cucumber/cucumber';\n\nclass Customer extends Actors.Human {}\ninitSemantics({ actors: { customer: Customer } });\n");
    write('shipping/semantics/init.ts', "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: {} });\n");

    expect((await played('types', '--root', path.join(project, 'orders'))).code).toBe(0);

    expect(fs.readFileSync(path.join(project, 'orders/semantics/semantic-types.generated.ts'), 'utf8')).toContain('customer');
    expect(fs.existsSync(path.join(project, 'shipping/semantics/semantic-types.generated.ts'))).toBe(false);
  });
});

describe('semantic-cucumber migrate-expressions and detach', () => {
  it('migrate-expressions rewrites the steps under --root alone', async () => {
    const steps = "import { Given } from '@cucumber/cucumber';\n\nGiven(/^the cart holds (\\d+) items$/, () => {});\n";
    const inside = write('orders/cart.steps.ts', steps);
    const outside = write('shipping/cart.steps.ts', steps);

    expect((await played('migrate-expressions', '--yes', '--root', path.join(project, 'orders'))).code).toBe(0);

    expect(fs.readFileSync(inside, 'utf8')).toContain("Given('the cart holds {int} items'");
    expect(fs.readFileSync(outside, 'utf8')).toBe(steps);
  });

  it('migrate-expressions --dry-run succeeds without writing, where the command alone fails for not having written', async () => {
    const steps = "import { Given } from '@cucumber/cucumber';\n\nGiven(/^the cart holds (\\d+) items$/, () => {});\n";
    const file = write('cart.steps.ts', steps);

    expect((await played('migrate-expressions')).code).toBe(2);
    expect(await played('migrate-expressions', '--dry-run')).toMatchObject({ code: 0, out: expect.stringContaining('the cart holds {int} items') });
    expect(fs.readFileSync(file, 'utf8')).toBe(steps);
  });

  it('detach restores the steps under --root alone', async () => {
    const attached = "import { Given } from '@semantic-cucumber/cucumber';\n";
    projectWithCucumber(path.join(project, 'orders'), { 'steps.ts': attached });
    const outside = write('shipping/steps.ts', attached);

    expect((await played('detach', '--root', path.join(project, 'orders'))).code).toBe(0);

    expect(fs.readFileSync(path.join(project, 'orders/steps.ts'), 'utf8')).toBe("import { Given } from '@cucumber/cucumber';\n");
    expect(fs.readFileSync(outside, 'utf8')).toBe(attached);
  });

  it('detach --dry-run names the file it would restore, and leaves it attached', async () => {
    projectWithCucumber(project, { 'steps.ts': "import { Given } from '@semantic-cucumber/cucumber';\n" });

    const { code, out } = await played('detach', '--dry-run');

    expect(code).toBe(0);
    expect(out).toContain('steps.ts');
    expect(fs.readFileSync(path.join(project, 'steps.ts'), 'utf8')).toContain('@semantic-cucumber/cucumber');
  });
});

describe('the report server a command reaches', () => {
  /** The user's own server, proven by the token in their home, on a port the system picks. */
  async function serverOfTheUser(answers: Readonly<Record<string, unknown>>): Promise<number> {
    const access = new ServerAccess();
    const server = http.createServer((request, response) => {
      const { port } = server.address() as AddressInfo;
      const proof = accessRoute(request.url ?? '/', request.method ?? 'GET', access, { protocol: CONTROL_PROTOCOL, port, version: '1.0.0' });
      if (proof !== undefined) return void response.end(proof('').body);
      const answer = answers[request.url ?? '/'];
      response.statusCode = answer === undefined ? 404 : 200;
      response.end(JSON.stringify(answer ?? null));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    const { port } = server.address() as AddressInfo;
    writeServerAccess(serverAccessFile({ platform: process.platform, env: process.env, home }, port), { protocol: CONTROL_PROTOCOL, port, pid: 77, token: access.token });
    return port;
  }

  const IDENTITY = { product: 'semantic-cucumber', version: '1.0.0', pid: 77, projects: ['/work/orders'] };

  it('is the one on the port --port gives, for server', async () => {
    const port = await serverOfTheUser({ [CONTROL_ROUTE]: IDENTITY });

    const { code, out } = await played('server', '--port', String(port));

    expect(code).toBe(0);
    expect(out).toContain(`runs on port ${port} (pid 77, version 1.0.0)`);
  });

  it('is the one on the port --port gives, for holes, which reads the holes of the application there', async () => {
    const hole = { id: 'unreceivedEvent:orders:OrderPlaced', kind: 'unreceivedEvent', fromService: 'orders', eventId: 'OrderPlaced' };
    const port = await serverOfTheUser({ [CONTROL_ROUTE]: IDENTITY, '/applications/marketplace/holes': { application: 'marketplace', holes: [hole] } });

    const { code, out } = await played('holes', 'marketplace', '--json', '--port', String(port));

    expect(code).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ application: 'marketplace', holes: [hole] });
  });

  it.each([['server'], ['holes', 'marketplace']])('is not looked for on a port no user may listen on, by %s', async (...command) => {
    expect(await played(...command, '--port', '80')).toMatchObject({ code: 2, out: '', err: expect.stringContaining('80') });
  });
});
