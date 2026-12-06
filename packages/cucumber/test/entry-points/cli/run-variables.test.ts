import { describe, expect, it } from 'vitest';
import { declaredVariables, runVariables } from '../../../src/entry-points/cli/environment/run-environment';

describe('run — the variables: declared defaults, export, stack', () => {
  it('takes env.vars when nothing is exported', () => {
    expect(runVariables({}, { TEST_DB_HOST: 'localhost' })).toEqual({ values: { TEST_DB_HOST: 'localhost' }, overridden: [] });
  });

  it('lets the exported variable win, and says so', () => {
    expect(runVariables({ TEST_DB_HOST: 'mysql-ci' }, { TEST_DB_HOST: 'localhost' })).toEqual({
      values: { TEST_DB_HOST: 'mysql-ci' },
      overridden: ['TEST_DB_HOST'],
    });
  });

  it('reports nothing when the export says the same as the file', () => {
    expect(runVariables({ TEST_DB_HOST: 'localhost' }, { TEST_DB_HOST: 'localhost' }).overridden).toEqual([]);
  });

  it('lets a chosen stack win over the export as over the file', () => {
    expect(runVariables({ DATABASE_URL: 'mysql://ci' }, { DATABASE_URL: 'mysql://local' }, { DATABASE_URL: 'postgres://stack' })).toEqual({
      values: { DATABASE_URL: 'postgres://stack' },
      overridden: [],
    });
  });
});

describe('run — the sequence trace switches the instrumentation on', () => {
  it('hands the service the trace file the project declares, as declared', () => {
    expect(declaredVariables({ sequenceTrace: 'reports/trace.ndjson', env: { vars: { TEST_DB_HOST: 'localhost' } } })).toEqual({
      SEMANTIC_CUCUMBER_TRACE_FILE: 'reports/trace.ndjson',
      TEST_DB_HOST: 'localhost',
    });
  });

  it('lets env.vars name another file, and sets nothing without a sequence trace', () => {
    expect(declaredVariables({ sequenceTrace: 'reports/trace.ndjson', env: { vars: { SEMANTIC_CUCUMBER_TRACE_FILE: '/app/trace.ndjson' } } })).toEqual({
      SEMANTIC_CUCUMBER_TRACE_FILE: '/app/trace.ndjson',
    });
    expect(declaredVariables({})).toEqual({});
  });
});
