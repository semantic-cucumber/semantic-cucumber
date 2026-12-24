import { Window } from '../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { REPORT_STYLE } from '../../../../../src/report/pages/run-report/document/report-style';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

// Lowered each time a view moves onto the tokens; the dark scheme waits for zero.
const HARD_CODED_COLOURS_LEFT = 61;

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function renderedReport(): Promise<Document> {
  const window = new Window({ url: 'http://localhost/report.html' });
  windows.push(window);
  window.document.write(renderFromModel({ ...buildReportModel(result), project: 'orders' }));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

function coloursOutsideTokens(template: string): string[] {
  const tokens = /:root \{[\s\S]*?\n\s*\}/.exec(template);
  const outside = tokens === null ? template : template.slice(0, tokens.index) + template.slice(tokens.index + tokens[0].length);
  return outside.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) ?? [];
}

describe('the foundations of the report', () => {
  it('opens every detail as a side sheet, the enlarged capture and the holes overlay aside', async () => {
    const document = await renderedReport();
    const dialogs = Array.from(document.querySelectorAll('dialog'));
    const fullScreen = ['ucLightboxDlg', 'holesOverlay'];

    const details = dialogs.filter((dialog) => !fullScreen.includes(dialog.id));

    expect(details.length).toBeGreaterThan(0);
    expect(details.filter((dialog) => !dialog.classList.contains('sheet')).map((dialog) => dialog.id)).toEqual([]);
  });

  it('shows the views of the explorer as tabs under the header, not as a choice among options', async () => {
    const document = await renderedReport();

    expect(document.getElementById('exploreSwitch')?.parentElement?.classList.contains('explore-tabs')).toBe(true);
  });

  it('lets no view add a colour of its own: the hard-coded ones only decrease', () => {
    expect(coloursOutsideTokens(REPORT_STYLE).length).toBeLessThanOrEqual(HARD_CODED_COLOURS_LEFT);
  });
});
