import { describe, expect, it } from 'vitest';
import type { Cell } from './cells';
import { cucumberConfigFor, manifestFor, nodeOptionsFor, pnpmWorkspaceFor, projectFilesFor, scriptNodeOptionsFor, stepsFor, tsconfigFor, withTwoCopies } from './project';

const packs = { system: '/packs/system.tgz', cucumber: '/packs/cucumber.tgz', otel: '/packs/otel.tgz', playwright: '/packs/playwright.tgz' };

function cell(values: Partial<Cell>): Cell {
  return { id: 'cell', node: 24, module: 'esm', loader: 'tsx', resolution: 'nodenext', packageManager: 'npm', cucumber: '10', ...values };
}

const json = (content: string): Record<string, unknown> => JSON.parse(content) as Record<string, unknown>;

describe('the manifest of a cell', () => {
  it('installs the library from the archives, as a user receives it', () => {
    const devDependencies = json(manifestFor(cell({}), packs).content)['devDependencies'] as Record<string, string>;

    expect(devDependencies['@semantic-cucumber/system']).toBe('file:/packs/system.tgz');
    expect(devDependencies['@semantic-cucumber/cucumber']).toBe('file:/packs/cucumber.tgz');
  });

  it('declares an ESM project as a module, and leaves a CommonJS one without a type', () => {
    expect(json(manifestFor(cell({ module: 'esm' }), packs).content)['type']).toBe('module');
    expect(json(manifestFor(cell({ module: 'cjs' }), packs).content)['type']).toBeUndefined();
  });

  it('brings the loader of the cell and the Cucumber line it plays, nothing else', () => {
    const devDependencies = json(manifestFor(cell({ loader: 'ts-node', module: 'cjs', cucumber: 'latest' }), packs).content)['devDependencies'] as Record<string, string>;

    expect(devDependencies['ts-node']).toBeDefined();
    expect(devDependencies['tsx']).toBeUndefined();
    expect(devDependencies['@cucumber/cucumber']).toBe('latest');
  });
});

describe('the tsconfig of a cell', () => {
  const options = (values: Partial<Cell>): Record<string, unknown> => json(tsconfigFor(cell(values)).content)['compilerOptions'] as Record<string, unknown>;

  it('pairs each resolution with the module setting it requires', () => {
    expect(options({ resolution: 'nodenext' })).toMatchObject({ module: 'nodenext', moduleResolution: 'nodenext' });
    expect(options({ resolution: 'bundler' })).toMatchObject({ module: 'preserve', moduleResolution: 'bundler' });
    expect(options({ resolution: 'node10', module: 'cjs', loader: 'ts-node' })).toMatchObject({ module: 'commonjs', moduleResolution: 'node10' });
    expect(options({ resolution: 'node10', module: 'esm' })).toMatchObject({ module: 'esnext' });
  });

  it('only checks the types of a project that runs its sources, and builds a compiled one with .js imports', () => {
    expect(options({ loader: 'tsx' })).toMatchObject({ noEmit: true, allowImportingTsExtensions: true });
    expect(options({ loader: 'compiled' })).toMatchObject({ outDir: 'dist', rewriteRelativeImportExtensions: true });
    expect(options({ loader: 'compiled' })['noEmit']).toBeUndefined();
  });
});

describe('the Cucumber configuration of a cell', () => {
  it('imports the support code of an ESM project and requires that of a CommonJS one', () => {
    expect(cucumberConfigFor(cell({ module: 'esm' }))).toMatchObject({ path: 'test/integration/cucumber.mjs' });
    expect(cucumberConfigFor(cell({ module: 'esm' })).content).toContain('"import"');
    expect(cucumberConfigFor(cell({ module: 'cjs', loader: 'ts-node' }))).toMatchObject({ path: 'test/integration/cucumber.cjs' });
    expect(cucumberConfigFor(cell({ module: 'cjs', loader: 'ts-node' })).content).toContain('"require"');
  });

  it('registers ts-node and the CommonJS tsx through Cucumber, and loads a compiled project from its build', () => {
    expect(cucumberConfigFor(cell({ module: 'cjs', loader: 'ts-node' })).content).toContain('ts-node/register');
    expect(cucumberConfigFor(cell({ module: 'cjs', loader: 'tsx' })).content).toContain('tsx/cjs');
    expect(cucumberConfigFor(cell({ loader: 'compiled' })).content).toContain('dist/test/integration/steps/**/*.js');
  });
});

describe('the Node options of a cell', () => {
  it('import tsx in an ESM project, and strip types behind a flag on Node 22 only', () => {
    expect(nodeOptionsFor(cell({ loader: 'tsx', module: 'esm' }))).toBe('--import tsx');
    expect(nodeOptionsFor(cell({ loader: 'native', node: 22 }))).toContain('--experimental-strip-types');
    expect(nodeOptionsFor(cell({ loader: 'native', node: 24 }))).toBe('');
  });
});

describe('the checks of a cell', () => {
  it('check types, pair the phrases, run the scenarios, then run them through semantic-cucumber', () => {
    expect(stepsFor(cell({})).map((step) => step.name)).toEqual(['typecheck', 'dry-run', 'run', 'semantic-run']);
  });

  it('give Cucumber the configuration of the suite, which it would not look for in that folder', () => {
    expect(stepsFor(cell({ module: 'esm' }))[2]?.args).toEqual(['--config', 'test/integration/cucumber.mjs']);
  });

  it('build a compiled project instead of checking its types without output', () => {
    expect(stepsFor(cell({ loader: 'compiled' }))[0]?.args).not.toContain('--noEmit');
    expect(stepsFor(cell({ loader: 'tsx' }))[0]?.args).toContain('--noEmit');
  });
});

describe('the pnpm workspace of a cell', () => {
  it('lets tsx build its esbuild under pnpm, and is not written otherwise', () => {
    expect(pnpmWorkspaceFor(cell({ packageManager: 'pnpm', loader: 'tsx' }))?.content).toContain('esbuild');
    expect(pnpmWorkspaceFor(cell({ packageManager: 'pnpm', loader: 'compiled' }))).toBeUndefined();
    expect(pnpmWorkspaceFor(cell({ packageManager: 'npm', loader: 'tsx' }))).toBeUndefined();
  });
});

describe('the init.ts of the two-copies control', () => {
  const init = "import { join } from 'node:path';\n\nimport { initSemantics } from '@semantic-cucumber/cucumber';\nimport { back } from '@semantic-cucumber/system';\n";

  it('requires cucumber as CommonJS beside system imported as ESM', () => {
    const source = withTwoCopies(init);

    expect(source).toContain("createRequire(join(process.cwd(), 'package.json'))('@semantic-cucumber/cucumber')");
    expect(source).not.toContain("import { initSemantics } from '@semantic-cucumber/cucumber';");
    expect(source).toContain("import { back } from '@semantic-cucumber/system';");
  });

  it('refuses an init.ts that no longer imports initSemantics the way it expects', () => {
    expect(() => withTwoCopies("import { back } from '@semantic-cucumber/system';")).toThrow('no longer imports initSemantics');
  });
});

describe('a driver cell', () => {
  const devDependencies = (values: Partial<Cell>): Record<string, string> => json(manifestFor(cell(values), packs).content)['devDependencies'] as Record<string, string>;

  it('installs the clients at the bottom of the promised range, or the newest', () => {
    expect(devDependencies({ clients: 'lowest' })).toMatchObject({ mysql2: '3.0.0', pg: '8.0.3', '@confluentinc/kafka-javascript': '1.4.0' });
    expect(devDependencies({ clients: 'highest' })).toMatchObject({ mysql2: 'latest', mongodb: 'latest' });
    // The socket.io client at both ends of its range, against a server of its major.
    expect(devDependencies({ clients: 'lowest' })).toMatchObject({ 'socket.io-client': '4.0.0', 'socket.io': '^4' });
    expect(devDependencies({ clients: 'highest' })).toMatchObject({ 'socket.io-client': 'latest', 'socket.io': '^4' });
    expect(devDependencies({})['socket.io']).toBeUndefined();
    expect(devDependencies({})['mysql2']).toBeUndefined();
  });

  it('checks its types, then its engines with the check file loaded by its own loader', () => {
    const steps = stepsFor(cell({ clients: 'lowest', module: 'cjs', loader: 'ts-node' }));

    expect(steps.map((step) => step.name)).toEqual(['typecheck', 'drivers']);
    expect(steps[1]).toMatchObject({ bin: { file: 'drivers.check.ts' }, nodeOptions: '--require ts-node/register' });
    expect(json(tsconfigFor(cell({ clients: 'lowest' })).content)['include']).toContain('drivers.check.ts');
  });

  it('installs pg below its floor when it is the old-client control', () => {
    expect(devDependencies({ clients: 'lowest', control: 'old-client' })['pg']).toBe('8.0.0');
  });

  it('is refused compiled, its check being run from source', () => {
    expect(() => stepsFor(cell({ clients: 'lowest', loader: 'compiled' }))).toThrow('runs its check from source');
  });

  it('lets pnpm fetch Kafka\'s native binary, beside tsx\'s esbuild', () => {
    expect(pnpmWorkspaceFor(cell({ packageManager: 'pnpm', loader: 'native', clients: 'lowest' }))?.content).toBe("allowBuilds:\n  '@confluentinc/kafka-javascript': true\n");
    expect(pnpmWorkspaceFor(cell({ packageManager: 'pnpm', loader: 'tsx', clients: 'highest' }))?.content).toContain('esbuild');
  });
});

describe('how Node loads a TypeScript file handed to it outside Cucumber', () => {
  it('follows the loader of the cell', () => {
    expect(scriptNodeOptionsFor(cell({ loader: 'tsx', module: 'esm' }))).toBe('--import tsx');
    expect(scriptNodeOptionsFor(cell({ loader: 'tsx', module: 'cjs' }))).toBe('--require tsx/cjs');
    expect(scriptNodeOptionsFor(cell({ loader: 'native', node: 24 }))).toBe('');
  });
});

describe('an otel cell', () => {
  const otelCell = (values: Partial<Cell>): Cell => cell({ otel: 'lowest', ...values });
  const devDependencies = (values: Partial<Cell>): Record<string, string> => json(manifestFor(cell(values), packs).content)['devDependencies'] as Record<string, string>;

  it('installs the instrumentation from its archive, with OpenTelemetry at its floor or anywhere in its range', () => {
    expect(devDependencies({ otel: 'lowest' })).toMatchObject({ '@semantic-cucumber/otel': 'file:/packs/otel.tgz', '@opentelemetry/api': '1.4.1', '@opentelemetry/core': '2.0.0' });
    expect(devDependencies({ otel: 'highest' })['@opentelemetry/api']).toBe('>=1.4.1 <1.10.0');
    expect(devDependencies({})['@semantic-cucumber/otel']).toBeUndefined();
  });

  it('only runs the suite through semantic-cucumber run, which starts the service', () => {
    expect(stepsFor(otelCell({})).map((step) => step.name)).toEqual(['typecheck', 'dry-run', 'semantic-run']);
  });

  it('writes the service in the module system of the project, and the run configuration that starts it instrumented', () => {
    const files = Object.fromEntries(projectFilesFor(otelCell({ module: 'cjs', loader: 'ts-node' }), packs).map((file) => [file.path, file.content]));
    const config = json(files['semantic-cucumber.json'] ?? '{}') as { sequenceTrace: string; env: { start: string } };

    expect(files['service/server.js']).toContain("const express = require('express');");
    expect(projectFilesFor(otelCell({ module: 'esm' }), packs).find((file) => file.path === 'service/server.js')?.content).toContain("import express from 'express';");
    expect(config.env.start).toBe('node --import @semantic-cucumber/otel/register service/server.js');
    expect(config.sequenceTrace).toBe('reports/sequence.ndjson');
    expect(projectFilesFor(cell({}), packs).map((file) => file.path)).not.toContain('semantic-cucumber.json');
  });

  it('starts the service\'s own SDK beside the library\'s when the project already has one, and only then', () => {
    const files = Object.fromEntries(projectFilesFor(otelCell({ otel: 'alongside' }), packs).map((file) => [file.path, file.content]));
    const start = (values: Partial<Cell>): string => (json(Object.fromEntries(projectFilesFor(otelCell(values), packs).map((file) => [file.path, file.content]))['semantic-cucumber.json'] ?? '{}') as { env: { start: string } }).env.start;

    expect(files['service/telemetry.cjs']).toContain('new NodeSDK(');
    expect(start({ otel: 'alongside' })).toBe('node --require ./service/telemetry.cjs --import @semantic-cucumber/otel/register service/server.js');
    expect(devDependencies({ otel: 'alongside' })).toMatchObject({ '@opentelemetry/sdk-node': '0.205.0', '@opentelemetry/auto-instrumentations-node': '0.64.0' });
    expect(Object.keys(Object.fromEntries(projectFilesFor(otelCell({}), packs).map((file) => [file.path, file.content])))).not.toContain('service/telemetry.cjs');
  });

  it('refuses protobufjs\'s install script under pnpm, as the otel README tells a pnpm user to', () => {
    expect(pnpmWorkspaceFor(otelCell({ packageManager: 'pnpm', loader: 'native' }))?.content).toBe('allowBuilds:\n  protobufjs: false\n');
    expect(pnpmWorkspaceFor(otelCell({ packageManager: 'npm' }))).toBeUndefined();
  });
});

describe('a front cell', () => {
  const frontCell = (values: Partial<Cell>): Cell => cell({ front: 'lowest', ...values });
  const devDependencies = (values: Partial<Cell>): Record<string, string> => json(manifestFor(cell(values), packs).content)['devDependencies'] as Record<string, string>;

  it('installs the browser client from its archive, with Playwright at its floor or its newest', () => {
    expect(devDependencies({ front: 'lowest' })).toMatchObject({ '@semantic-cucumber/playwright': 'file:/packs/playwright.tgz', '@playwright/test': '1.42.0' });
    expect(devDependencies({ front: 'highest' })['@playwright/test']).toBe('latest');
    expect(devDependencies({})['@semantic-cucumber/playwright']).toBeUndefined();
  });

  it('downloads Chromium first, then runs the suite through semantic-cucumber run, which serves the page', () => {
    const steps = stepsFor(frontCell({}));

    expect(steps.map((step) => step.name)).toEqual(['browser', 'typecheck', 'dry-run', 'semantic-run']);
    expect(steps[0]?.args).toEqual(['install', 'chromium']);
  });
});
