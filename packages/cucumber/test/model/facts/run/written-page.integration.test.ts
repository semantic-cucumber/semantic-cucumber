import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { readReportModelFile } from '../../../../src/model/facts/run/frozen-model';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const suite = path.join(packageRoot, 'test/fixtures/open-handle-suite');
const bin = path.join(packageRoot, 'bin/semantic-cucumber.js');

const RUN_TIMEOUT_MS = 60_000;

const OPEN_API = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'orders', version: '1' },
  paths: { '/orders': { get: { responses: { 200: { description: 'ok' } } }, post: { responses: { 201: { description: 'ok' } } } } },
});

function run(args: readonly string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], { cwd: packageRoot, stdio: 'ignore', env: { ...process.env, SEMANTIC_CUCUMBER_NO_REGISTRY: '1' } });
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

/** The model a page carries, as its script reads it. */
function embeddedHttp(page: string): unknown {
  const start = page.indexOf('"http":');
  expect(start).toBeGreaterThan(-1);
  const value = page.slice(start + '"http":'.length);
  if (value.startsWith('null')) return null;
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '{' || value[index] === '[') depth += 1;
    if (value[index] === '}' || value[index] === ']') depth -= 1;
    if (depth === 0) return JSON.parse(value.slice(0, index + 1));
  }
  throw new Error('unterminated http entry');
}

describe('the page a run writes', () => {
  let scratch: string | undefined;

  afterEach(() => {
    if (scratch !== undefined) fs.rmSync(scratch, { recursive: true, force: true });
  });

  it('shows the routes its frozen model counts, read from the same inventory', async () => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-written-page-'));
    const routes = path.join(scratch, 'openapi.json');
    fs.writeFileSync(routes, OPEN_API);
    const reports = path.join(scratch, 'reports');

    expect(await run(['run', '--root', suite, '--reports', reports, '--http-routes', routes, '--no-serve'])).toBe(0);

    const modelFile = fs.readdirSync(reports).find((file) => file.endsWith('.model.json'));
    expect(modelFile).toBeDefined();
    const model = readReportModelFile(path.join(reports, modelFile ?? ''));
    expect(model.http?.total).toBe(2);
    expect(embeddedHttp(fs.readFileSync(path.join(reports, 'semantic-report.html'), 'utf8'))).toEqual(model.http);
  }, RUN_TIMEOUT_MS);
});
