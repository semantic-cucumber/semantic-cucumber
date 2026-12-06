import { describe, expect, it } from 'vitest';
import { readCheckedCommandLine } from '../../../../src/entry-points/cli/command-line/command-line';
import { RUN_SPECIFICATION, RunOptions } from '../../../../src/entry-points/cli/run/run-options';

const inATerminal = { env: {}, stdoutIsTerminal: true };
const optionsOf = (argv: readonly string[], where = inATerminal) => new RunOptions(readCheckedCommandLine(argv, RUN_SPECIFICATION), where);

describe('the options of run', () => {
  it('give where the project and its routes are, what to play and how', () => {
    const options = optionsOf([
      'features/orders', '--root', 'test/it', '--http-routes', 'openapi.json', '--stack', 'postgres,rabbit', '--tags', '@smoke',
      '--profile', 'ci', '--all-scenarios', '--port', '4300', '--open', '--reuse-env', '--fresh', '--observe',
    ]);

    expect(options).toMatchObject({
      sources: { root: 'test/it', rootGiven: true },
      routes: { httpRoutes: 'openapi.json' },
      targets: ['features/orders'],
      stack: ['postgres', 'rabbit'],
      tags: '@smoke',
      profile: 'ci',
      allScenarios: true,
      port: '4300',
      open: true,
      reuseEnv: true,
      fresh: true,
      observe: true,
      noServe: false,
    });
  });

  it('write the report without serving it under CI or outside a terminal, unless --serve asks', () => {
    expect(optionsOf([], { env: { CI: 'true' }, stdoutIsTerminal: true }).noServe).toBe(true);
    expect(optionsOf([], { env: {}, stdoutIsTerminal: false }).noServe).toBe(true);
    expect(optionsOf(['--serve'], { env: { CI: 'true' }, stdoutIsTerminal: false }).noServe).toBe(false);
    expect(optionsOf(['--no-serve']).noServe).toBe(true);
  });
});
