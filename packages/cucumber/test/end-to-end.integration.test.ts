import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { packageBin } from './fixtures/package-bin';

const run = promisify(execFile);
const fixture = path.dirname(fileURLToPath(import.meta.url)) + '/fixtures/cucumber-project';
const packageRoot = path.resolve(fixture, '../../..');

/**
 * "An existing Cucumber project goes green by changing only its imports" can only be checked by running the real
 * binary on a project. The fixture imports nothing from `@cucumber/cucumber`: its step definitions all come from
 * the facade.
 */
describe('a Cucumber project driven by the facade', () => {
  let stdout = '';

  beforeAll(async () => {
    const result = await run(
      ...packageBin('@cucumber/cucumber', 'cucumber-js', ['--config', 'test/fixtures/cucumber-project/cucumber.json']),
      { cwd: packageRoot, env: { ...process.env, NODE_OPTIONS: '--import tsx' } },
    );
    stdout = result.stdout;
  }, 60_000);

  it('runs the scenario successfully', () => {
    expect(stdout).toContain('1 scenario (1 passed)');
    expect(stdout).toContain('3 steps (3 passed)');
  });
});
