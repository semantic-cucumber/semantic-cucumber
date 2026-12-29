import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../../src/entry-points/cli/main';
import { writeRunFile } from '../../../src/model/facts/run/run-file';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import type { ProjectSnapshot } from '../../../src/workspace/history/trends/project-snapshot';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';

const INIT = `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

class Customer extends Actors.Human {}
initSemantics({ infra: back({ baseUrl: 'http://localhost:3000' }), actors: { customer: Customer } });
`;

function useCaseSteps(name: string, description: string, route: { readonly method: string; readonly path: string }, phrase: string): string {
  return `import { UseCases, When } from '@semantic-cucumber/cucumber';

export const ${name} = UseCases.create({ description: '${description}', http: { route: { method: '${route.method}', path: '${route.path}' }, access: 'public', exec: (http) => http.call() } });
When.ActorPerforms('the {customer} ${phrase}', (actor) => actor.performs(${name}));
`;
}

function scenarioFeature(title: string, phrase: string): string {
  return `Feature: ${title}\n\n  Scenario: ${title}\n    When the customer ${phrase}\n`;
}

const API = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'shop', version: '1' },
  paths: { '/orders': { get: { responses: {} }, post: { responses: {} } }, '/monitoring/health': { get: { responses: {} } } },
});

let home: string;
let elsewhere: string;
let suite: string;
const projects = () => ({ file: path.join(home, 'state', 'projects.json'), env: {} });
const browser = { open: () => undefined, serve: () => undefined };

function write(relative: string, content: string): string {
  const file = path.join(suite, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

/** Plays a command from a folder that holds no suite: what it reads can only come from its options. */
async function played(...argv: string[]): Promise<{ readonly code: number; readonly said: string }> {
  const lines: string[] = [];
  const code = await main(argv, { out: (line) => lines.push(line), err: (line) => lines.push(line) }, browser, projects());
  return { code, said: lines.join('\n') };
}

const PARCEL_USE_CASE = `import { UseCases } from '@semantic-cucumber/cucumber';

export const sendParcel = UseCases.create({ description: 'Send a parcel', http: { route: { method: 'POST', path: '/parcels' }, access: 'public', exec: (http) => http.call() } });
`;
const PARCEL_STEPS = `import { When } from '@semantic-cucumber/cucumber';
import { sendParcel } from '../semantics/domains/shipping/shipping.use-cases';

When.ActorPerforms('the {courier} sends a parcel', (actor) => actor.performs(sendParcel));
`;
// No import of the system: only its declaration of the actors tells this file from any other.
const ACTORS_ALONE = `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';

class Courier extends Actors.Human {}
initSemantics({ actors: { courier: Courier } });
`;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'where-a-command-reads-')));
  elsewhere = path.join(home, 'elsewhere');
  fs.mkdirSync(elsewhere);
  suite = path.join(home, 'shop');
  write('package.json', JSON.stringify({ name: 'shop' }));
  write('semantics/init.ts', INIT);
  write('ordering/place-order.feature', scenarioFeature('Place an order', 'places an order'));
  write('cart/empty-cart.feature', scenarioFeature('Empty the cart', 'empties the cart'));
  write('ordering-steps/order.steps.ts', useCaseSteps('placeOrder', 'Place an order', { method: 'POST', path: '/orders' }, 'places an order'));
  write('cart-steps/cart.steps.ts', useCaseSteps('emptyCart', 'Empty the cart', { method: 'DELETE', path: '/cart' }, 'empties the cart'));
  write('contract/shop-api.json', API);
  vi.spyOn(process, 'cwd').mockReturnValue(elsewhere);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(home, { recursive: true, force: true });
});

const written = () => path.join(elsewhere, 'written');

describe.each(['check', 'analyse'])('semantic-cucumber %s — the suite it reads', (command) => {
  it('is the one under --root, none being where the command is played', async () => {
    expect((await played(command)).code).toBe(4);
    expect((await played(command, '--root', suite)).said).toContain('Checked 2 .feature files: 2 steps, 2 definitions.');
  });

  it('is narrowed to the scenarios under --features and the definitions under --steps', async () => {
    const { code, said } = await played(command, '--root', suite, '--features', 'ordering', '--steps', 'ordering-steps');

    expect(code).toBe(0);
    expect(said).toContain('Checked 1 .feature file: 1 step, 1 definition.');
  });

  it('is judged on the definitions under --steps alone', async () => {
    const { said } = await played(command, '--root', suite, '--features', 'ordering', '--steps', 'cart-steps');

    expect(said).toContain('1 step without definition');
  });

  it('brings what its last run showed, read under --reports', async () => {
    const reports = path.join(elsewhere, 'nightly');
    fs.mkdirSync(reports);
    writeRunFile(path.join(reports, 'semantic-exec.json'), [
      { feature: 'ordering/place-order.feature', scenario: 'Place an order', line: 3, status: 'passed', durationMs: 1, uncalledStubs: ['stock:readStock'] } as never,
    ]);

    expect((await played(command, '--root', suite)).said).not.toContain('stock:readStock');
    expect((await played(command, '--root', suite, '--reports', reports)).said).toContain('stock:readStock');
  });
});

describe('semantic-cucumber analyse --strict', () => {
  it('fails on a warning the command alone passes over', async () => {
    fs.writeFileSync(path.join(elsewhere, 'semantic-cucumber.json'), JSON.stringify({ reprots: 'out' }));

    expect((await played('analyse', '--root', suite)).code).toBe(0);
    expect((await played('analyse', '--root', suite, '--strict')).code).toBe(1);
  });
});

describe.each(['matrix', 'branches'])('semantic-cucumber %s — the use cases it shows', (command) => {
  it('are those the suite under --root plays, none being where the command is played', async () => {
    expect((await played(command)).code).toBe(4);

    const { code, said } = await played(command, '--root', suite);

    expect(code).toBe(0);
    expect(said).toContain('Place an order');
    expect(said).toContain('Empty the cart');
  });

  it('are those the scenarios under --features play', async () => {
    const { said } = await played(command, '--root', suite, '--features', 'ordering', '--steps', '.');

    expect(said).toContain('Place an order');
    expect(said).not.toContain('Empty the cart');
  });

  it('are those the definitions under --steps play', async () => {
    const { said } = await played(command, '--root', suite, '--steps', 'cart-steps');

    expect(said).toContain('Empty the cart');
    expect(said).not.toContain('Place an order');
  });
});

describe('the use cases of a suite, against its actors', () => {
  it('are a row each with a mark by actor in matrix, and a list of branches by actor in branches', async () => {
    expect((await played('matrix', '--root', suite)).said).toMatch(/^ +customer$[\s\S]*^Place an order +✓$/m);
    expect((await played('branches', '--root', suite)).said).toMatch(/^Place an order\n {2}customer\n {4}·/m);
  });
});

describe('semantic-cucumber report --out — the page it writes', () => {
  const pageOf = async (...options: string[]): Promise<{ readonly said: string; readonly page: string }> => {
    const { said } = await played('report', '--root', suite, '--out', written(), ...options);
    return { said, page: fs.readFileSync(written(), 'utf8') };
  };

  it('holds the scenarios under --features and what the definitions under --steps say of them', async () => {
    const both = await pageOf();
    const ordering = await pageOf('--features', 'ordering', '--steps', 'ordering-steps');
    const undefinedSteps = await pageOf('--features', 'ordering', '--steps', 'cart-steps');

    expect(both.said).toContain('2 .feature files · 2 scenarios · 2 steps · 2 use cases');
    expect(ordering.said).toContain('1 .feature file · 1 scenario · 1 step · 1 use case');
    expect(ordering.page).toContain('placeOrder');
    expect(ordering.page).not.toContain('empty-cart.feature');
    expect(undefinedSteps.page).not.toContain('placeOrder');
  });

  it('holds the run found under --reports', async () => {
    const reports = path.join(elsewhere, 'nightly');
    fs.mkdirSync(reports);
    writeRunFile(path.join(reports, 'semantic-exec.json'), [{ feature: 'ordering/place-order.feature', scenario: 'Place an order', line: 3, status: 'passed', durationMs: 7 }]);

    expect((await pageOf()).said).toContain('analysis only, no run');
    expect((await pageOf('--reports', reports)).page).toContain('"durationMs":7');
  });

  it('counts the routes --http-routes names, but those --http-exclude leaves out', async () => {
    const none = await pageOf();
    const every = await pageOf('--http-routes', path.join(suite, 'contract/shop-api.json'));
    const counted = await pageOf('--http-routes', path.join(suite, 'contract/shop-api.json'), '--http-exclude', '/monitoring/*');

    expect(none.page).not.toContain('/monitoring/health');
    expect(every.page).toContain('"untested":[{"method":"GET","path":"/orders"},{"method":"GET","path":"/monitoring/health"}]');
    expect(counted.page).toContain('"untested":[{"method":"GET","path":"/orders"}]');
  });
});

describe('semantic-cucumber model — the facts it writes', () => {
  interface WrittenModel {
    readonly http?: { readonly routes: readonly { readonly path: string }[]; readonly exclude: readonly string[] };
    readonly run?: { readonly runs: readonly { readonly scenario: string }[] };
    readonly analysis: { readonly models: readonly { readonly scenario: string }[]; readonly useCases: readonly { readonly name: string }[] };
  }
  const modelOf = async (...options: string[]): Promise<WrittenModel> => {
    await played('model', '--root', suite, '--out', written(), ...options);
    return JSON.parse(fs.readFileSync(written(), 'utf8')) as WrittenModel;
  };

  it('are those of the scenarios under --features and of the definitions under --steps', async () => {
    const { analysis } = await modelOf('--features', 'ordering', '--steps', 'cart-steps');

    expect(analysis.models.map(({ scenario }) => scenario)).toEqual(['Place an order']);
    expect(analysis.useCases.map(({ name }) => name)).toEqual(['emptyCart']);
  });

  it('hold the run found under --reports', async () => {
    const reports = path.join(elsewhere, 'nightly');
    fs.mkdirSync(reports);
    writeRunFile(path.join(reports, 'semantic-exec.json'), [{ feature: 'ordering/place-order.feature', scenario: 'Place an order', line: 3, status: 'passed', durationMs: 7 }]);

    expect(await modelOf()).not.toHaveProperty('run');
    expect((await modelOf('--reports', reports)).run?.runs.map(({ scenario }) => scenario)).toEqual(['Place an order']);
  });

  it('hold the routes --http-routes names, and the ones --http-exclude leaves out of the coverage', async () => {
    const { http } = await modelOf('--http-routes', path.join(suite, 'contract/shop-api.json'), '--http-exclude', '/monitoring/*');

    expect(http?.routes.map((route) => route.path)).toEqual(['/orders', '/orders', '/monitoring/health']);
    expect(http?.exclude).toEqual(['/monitoring/*']);
  });
});

describe('semantic-cucumber history — the project it works on', () => {
  function committed(): void {
    const git = (...args: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: suite });
    git('init', '--quiet', '--initial-branch=main');
    git('add', '--all');
    git('commit', '--quiet', '-m', 'Sell in the shop');
  }

  async function onlyPointOf(...options: string[]): Promise<ProjectSnapshot> {
    committed();
    expect((await played('history', 'backfill', '--root', suite, ...options)).code).toBe(0);
    const points = new ProjectStore(path.join(home, 'state', 'store')).history.track('shop', 'main');
    expect(points).toHaveLength(1);
    return points[0]!;
  }

  function runFileKeptForTheServer(): string | undefined {
    return new ProjectRegistry(projects().file).list()[0]?.launch?.runFile;
  }

  it('backfill measures the suite under --root, none being where the command is played', async () => {
    expect(await played('history', 'backfill')).toMatchObject({ code: 2, said: expect.stringContaining('No project here') });

    expect((await onlyPointOf()).measures.scenarios).toBe(2);
  });

  it('backfill reads --features and --steps from the suite, as every other command', async () => {
    const { measures, useCases } = await onlyPointOf('--features', 'ordering', '--steps', 'cart-steps');

    expect([measures.scenarios, useCases.map(({ name }) => name)]).toEqual([1, ['Empty the cart']]);
  });

  it('backfill counts the scenarios under --features and the use cases under --steps', async () => {
    const { measures, useCases } = await onlyPointOf('--features', path.join(suite, 'ordering'), '--steps', path.join(suite, 'cart-steps'));

    expect(measures.scenarios).toBe(1);
    expect(useCases.map(({ name }) => name)).toEqual(['Empty the cart']);
  });

  it('backfill counts the routes --http-routes names', async () => {
    expect((await onlyPointOf('--http-routes', path.join(suite, 'contract/shop-api.json'))).measures.routes?.total).toBe(3);
  });

  it('backfill leaves the routes of --http-exclude out of its count', async () => {
    const { measures } = await onlyPointOf('--http-routes', path.join(suite, 'contract/shop-api.json'), '--http-exclude', '/monitoring/*');

    expect(measures.routes?.total).toBe(2);
  });

  it('publish sends the results of the suite under --root', async () => {
    expect((await played('history', 'publish')).said).toContain('No project here');
    expect((await played('history', 'publish', '--root', suite)).said).toContain('shop declares no repository to publish to');
  });

  it.each(['backfill', 'publish'])('%s tells the report server the reports are under --reports', async (action) => {
    committed();

    await played('history', action, '--root', suite, '--reports', 'nightly');

    expect(runFileKeptForTheServer()).toBe(path.join(elsewhere, 'nightly', 'semantic-exec.json'));
  });
});

describe('--steps, on a suite that declares its use cases and its actors in semantics/', () => {
  it('names where the phrases are, never loses what they play', async () => {
    write('semantics/init.ts', ACTORS_ALONE);
    write('semantics/domains/shipping/shipping.use-cases.ts', PARCEL_USE_CASE);
    write('steps/parcel.steps.ts', PARCEL_STEPS);
    write('features/shipping/send-parcel.feature', 'Feature: Send a parcel\n\n  Scenario: Send a parcel\n    When the courier sends a parcel\n');

    expect(await played('check', '--root', suite, '--features', 'features', '--steps', 'steps')).toMatchObject({ code: 0, said: expect.not.stringMatching(/No type named|playing no use case/) });
    expect((await played('matrix', '--root', suite, '--features', 'features', '--steps', 'steps')).said).toContain('Send a parcel');
  });
});
