import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../src/model/check';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { checkNotes, initFileNote } from '../../../../src/entry-points/cli/check/check-notes';

describe('the init file check names', () => {
  // The features and the steps are named from the analysed root: a file named from elsewhere reads as another project.
  it('is named from the analysed root, as the other files of the report are', () => {
    const result = { editor: { infra: { initFile: '/repository/tests/semantics/init.ts' } } } as unknown as CheckResult;

    expect(initFileNote(result, '/repository/tests')).toEqual({ initFile: 'semantics/init.ts' });
  });

  it('is absent while the project calls no initSemantics', () => {
    expect(initFileNote({ editor: {} } as unknown as CheckResult, '/repository/tests')).toEqual({});
  });
});

describe('the last run check reads', () => {
  const analysis = { models: [], actions: [], featureFiles: 1, stepFiles: 1, editor: {} } as unknown as CheckResult;

  function lastRunSaidOf(content: string): readonly string[] | undefined {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'check-notes-'));
    const runFile = path.join(folder, 'semantic-exec.json');
    fs.writeFileSync(runFile, content);
    try {
      return checkNotes(analysis, { runFile, locale: 'en' }, createTranslator(CATALOGS.en, 'en')).lastRun;
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }

  // Taken for no run at all, it left the reader looking for a run they had just made.
  it('is said not read, with what to do, when another version of the library wrote it', () => {
    expect(lastRunSaidOf(JSON.stringify({ format: 4, runs: [] }))?.join()).toMatch(/not read.*format 4.*format 3.*Update semantic-cucumber/);
    expect(lastRunSaidOf(JSON.stringify({ version: 2, runs: [] }))?.join()).toMatch(/not read.*format 2.*format 3.*Run the scenarios again/);
  });

  it('is dated by its last scenario, not by its file, which a copy dates again', () => {
    const run = (line: number, endedAt: string) => ({ feature: 'a.feature', scenario: 's', line, status: 'passed', durationMs: 1, endedAt });
    const said = lastRunSaidOf(JSON.stringify({ format: 3, runs: [run(3, '2026-10-24T12:00:00.000Z'), run(9, '2026-10-23T12:00:00.000Z')] }));

    expect(said?.join()).toContain('(10/24/26,');
  });

  it('counts as none when its file is damaged', () => {
    expect(lastRunSaidOf('{"version":2,')).toBeUndefined();
  });
});
