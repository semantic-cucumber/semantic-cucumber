import { describe, expect, it } from 'vitest';
import { writesReportOnly } from '../../../../src/entry-points/cli/run/run-serving';
import { readCheckedCommandLine } from '../../../../src/entry-points/cli/command-line/command-line';
import { RUN_SPECIFICATION } from '../../../../src/entry-points/cli/run/run-options';

const line = (...argv: string[]) => readCheckedCommandLine(argv, RUN_SPECIFICATION);

describe('run — serving the report or handing back control', () => {
  it('serves the report in an interactive terminal, outside CI', () => {
    expect(writesReportOnly(line(), {}, true)).toBe(false);
  });

  it('hands back control under CI, without having to think of it', () => {
    expect(writesReportOnly(line(), { CI: 'true' }, true)).toBe(true);
    expect(writesReportOnly(line(), { CI: '1' }, true)).toBe(true);
  });

  it('does not take CI=false or empty for a CI', () => {
    expect(writesReportOnly(line(), { CI: 'false' }, true)).toBe(false);
    expect(writesReportOnly(line(), { CI: '' }, true)).toBe(false);
  });

  it('hands back control when the output is not a terminal (pipe, redirection)', () => {
    expect(writesReportOnly(line(), {}, false)).toBe(true);
  });

  it('obeys --no-serve and --serve, which take precedence over the context', () => {
    expect(writesReportOnly(line('--no-serve'), {}, true)).toBe(true);
    expect(writesReportOnly(line('--serve'), { CI: 'true' }, false)).toBe(false);
  });
});

describe('opening the browser by itself', () => {
  it('happens in a terminal outside CI only', async () => {
    const { opensBrowserByItself } = await import('../../../../src/entry-points/cli/run/run-serving');

    expect(opensBrowserByItself({}, true)).toBe(true);
    expect(opensBrowserByItself({}, false)).toBe(false);
    expect(opensBrowserByItself({ CI: 'true' }, true)).toBe(false);
  });
});
