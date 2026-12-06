import { describe, expect, it } from 'vitest';
import { CommandLine, readCommandLine } from '../../../../src/entry-points/cli/command-line/command-line';
import { ANALYSED_SOURCES, combined, projectSourcesOf, REPORTS, ROOT, ROUTES, routeOptionsOf } from '../../../../src/entry-points/cli/command-line/project-options';

const lineOf = (argv: readonly string[]): CommandLine => {
  const line = readCommandLine(argv, combined(ROOT, ANALYSED_SOURCES, REPORTS, ROUTES, { flags: ['--strict'], values: [] }));
  if (!(line instanceof CommandLine)) throw new Error(JSON.stringify(line));
  return line;
};

describe('the options that say where a project and its routes are', () => {
  it('give the root given, and say it was given', () => {
    expect(projectSourcesOf(lineOf(['--root', 'test/integration', '--features', 'features', '--steps', 'steps', '--reports', 'out']))).toEqual({
      root: 'test/integration',
      rootGiven: true,
      features: 'features',
      steps: 'steps',
      reports: 'out',
    });
  });

  it('take the current folder for the root when none is given, and say none was', () => {
    expect(projectSourcesOf(lineOf([]))).toMatchObject({ root: process.cwd(), rootGiven: false });
  });

  it('give the inventory of the routes and what it excludes', () => {
    expect(routeOptionsOf(lineOf(['--http-routes', 'openapi.json', '--http-exclude', '/internal/*']))).toEqual({ httpRoutes: 'openapi.json', httpExclude: '/internal/*' });
  });

  it('combine into one specification the parts a command reads', () => {
    expect(combined(ROOT, { flags: ['--strict'], values: [] })).toEqual({ flags: ['--strict'], values: ['--root'], companions: {} });
  });
});
