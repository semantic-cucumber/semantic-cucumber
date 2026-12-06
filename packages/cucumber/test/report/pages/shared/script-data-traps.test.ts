import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { check } from '../../../../src/model/check';
import { renderReportV2 } from '../../../../src/report/pages/run-report/document/render-report';
import { projectRail } from '../../../../src/report/pages/shared/rail/project-rail';
import { renderServerHome } from '../../../../src/report/pages/server-home/server-home-page';
import type { ProjectChoice } from '../../../../src/workspace/registry/applications/project-choices';
import { TRAPS_FOR_A_SCRIPT, everyJsonScriptIn } from '../../script-data-reading';

/** Every JSON script reads back whole, and the name the user typed is found intact in one of them. */
function keepsWhole(page: string, trap: string): void {
  const data = everyJsonScriptIn(page);
  expect(data.length).toBeGreaterThan(0);
  expect(data.some((value) => JSON.stringify(value).includes(trap))).toBe(true);
}

const projectNamed = (name: string): ProjectChoice => ({ id: 'trap', name, path: `/work/${name}`, current: false, live: true }) as ProjectChoice;

describe('a page whose data a user named', () => {
  it.each(TRAPS_FOR_A_SCRIPT)('the report keeps a scenario named %s whole', (trap) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'script-traps-'));
    try {
      const page = renderReportV2(check({ root }), root, undefined, [{ feature: 'a.feature', scenario: trap, line: 1, status: 'passed', durationMs: 1 }]);

      keepsWhole(page, trap);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.each(TRAPS_FOR_A_SCRIPT)('the rail keeps a project named %s whole', (trap) => {
    const page = projectRail([projectNamed(trap)], createTranslator(CATALOGS.en, 'en'), 'en');

    keepsWhole(page, trap);
  });

  it.each(TRAPS_FOR_A_SCRIPT)("the server's home keeps a project named %s whole", (trap) => {
    const page = renderServerHome([projectNamed(trap)], 'en');

    keepsWhole(page, trap);
  });
});
