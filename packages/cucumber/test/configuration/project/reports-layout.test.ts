import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPORT_PAGE, RUN_FILE, ReportsLayout } from '../../../src/configuration/project/reports-layout';

describe('the layout of a reports folder', () => {
  it('names the run file, the page and the stream of the execution report inside its folder', () => {
    const layout = ReportsLayout.of('reports');

    expect(layout.runFile).toBe(path.join('reports', 'semantic-exec.json'));
    expect(layout.page).toBe(path.join('reports', 'semantic-report.html'));
    expect(layout.stream).toBe(path.join('reports', '.execution-report.stream'));
  });

  it("gives each stack of a matrix a folder of its own, under the matrix's, with its run log", () => {
    const stack = ReportsLayout.of('/project/reports').stack(['mysql', 'kafka']);

    expect(stack.folder).toBe(path.join('/project/reports', 'stacks', 'mysql+kafka'));
    expect(stack.runFile).toBe(path.join('/project/reports', 'stacks', 'mysql+kafka', 'semantic-exec.json'));
    expect(stack.runLog).toBe(path.join('/project/reports', 'stacks', 'mysql+kafka', 'run.log'));
  });

  it('takes the folder the command line gives before the one the project configures, and resolves it from where the run works', () => {
    expect(ReportsLayout.ofRun('/project', 'out', 'configured').folder).toBe(path.resolve('/project', 'out'));
    expect(ReportsLayout.ofRun('/project', undefined, 'configured').folder).toBe(path.resolve('/project', 'configured'));
    expect(ReportsLayout.ofRun('/project', undefined, undefined).folder).toBe(path.resolve('/project', 'reports'));
  });

  it("names the suite's own folder, the one the project configures, whatever the command line says", () => {
    expect(ReportsLayout.ofSuite('/project', 'configured').folder).toBe(path.resolve('/project', 'configured'));
    expect(ReportsLayout.ofSuite('/project', undefined).folder).toBe(path.resolve('/project', 'reports'));
  });

  it('gives the bare file names, for the scripts written into a project whatever the system', () => {
    expect([RUN_FILE, REPORT_PAGE]).toEqual(['semantic-exec.json', 'semantic-report.html']);
  });
});
