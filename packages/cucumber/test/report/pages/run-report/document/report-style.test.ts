import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { REPORT_STYLE } from '../../../../../src/report/pages/run-report/document/report-style';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

/** The page as a reader's browser parses it, no script run. */
function documentOf(page: string): Document {
  const window = new Window({ settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });
  window.document.write(page);
  return window.document as unknown as Document;
}

describe('the stylesheets of the report', () => {
  it("carries the report's stylesheet as it is written, at the end of the page's head", () => {
    const head = documentOf(renderFromModel(buildReportModel(result))).head;

    expect([head.lastElementChild?.tagName, head.lastElementChild?.textContent]).toEqual(['STYLE', `\n${REPORT_STYLE}`]);
  });

  it('carries no other stylesheet in its body: the home reads its rules from the one in the head', () => {
    const body = documentOf(renderFromModel(buildReportModel(result))).body;

    expect(body.querySelectorAll('style').length).toBe(0);
  });
});
