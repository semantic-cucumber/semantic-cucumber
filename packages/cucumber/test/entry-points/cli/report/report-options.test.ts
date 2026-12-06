import { describe, expect, it } from 'vitest';
import { CommandLine, readCommandLine, type OptionSpecification } from '../../../../src/entry-points/cli/command-line/command-line';

const lineOf = (argv: readonly string[], specification: OptionSpecification): CommandLine => {
  const line = readCommandLine(argv, specification);
  if (!(line instanceof CommandLine)) throw new Error(JSON.stringify(line));
  return line;
};

import { LINK_SPECIFICATION, LinkOptions, MODEL_SPECIFICATION, ModelOptions, REPORT_SPECIFICATION, ReportOptions, SERVE_SPECIFICATION, ServeOptions } from '../../../../src/entry-points/cli/report/report-options';

describe('the options of report, serve, model and link', () => {
  it('report: where the project and its routes are, and what the page does', () => {
    const options = new ReportOptions(lineOf(['--http-routes', 'openapi.json', '--from-run', 'run.json', '--out', 'r.html', '--open', '--port', '4300', '--analyse', '--execution'], REPORT_SPECIFICATION));

    expect(options).toMatchObject({ routes: { httpRoutes: 'openapi.json' }, fromRun: 'run.json', out: 'r.html', open: true, port: '4300', analyse: true, execution: true });
  });

  it('serve, model and link: what each reads', () => {
    expect(new ServeOptions(lineOf(['--open'], SERVE_SPECIFICATION))).toMatchObject({ open: true, sources: { rootGiven: false } });
    expect(new ModelOptions(lineOf(['--out', 'm.json', '--from-run', 'r.json'], MODEL_SPECIFICATION))).toMatchObject({ out: 'm.json', fromRun: 'r.json' });
    expect(new LinkOptions(lineOf(['--pretty'], LINK_SPECIFICATION)).pretty).toBe(true);
  });
});
