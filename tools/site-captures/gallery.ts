import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Browser } from '@playwright/test';

import type { Locale } from '../../packages/cucumber/src/i18n';
import { ReportPage } from './report-page';

export interface ScenarioViews {
  readonly report: string;
  readonly action: string;
  readonly scenario: string;
}

// The width of the report's own page: the use case keeps the layout it gets here.
const REPORT_WINDOW = { viewport: { width: 1100, height: 900 } } as const;

export function captureFileName(name: string, locale: Locale): string {
  return `${name}.${locale}.json`;
}

export async function captureUseCase(browser: Browser, views: ScenarioViews, locale: Locale, outDirectory: string): Promise<void> {
  const report = await ReportPage.open(browser, views.report, locale, REPORT_WINDOW);
  await report.exploreScenario(views.action, views.scenario);
  writeFileSync(join(outDirectory, captureFileName('use-case', locale)), JSON.stringify(await report.useCaseFragment()));
  await report.close();
}

export async function captureSequence(browser: Browser, views: ScenarioViews, locale: Locale, outDirectory: string): Promise<void> {
  const report = await ReportPage.open(browser, views.report, locale, REPORT_WINDOW);
  await report.exploreScenario(views.action, views.scenario);
  writeFileSync(join(outDirectory, captureFileName('sequence', locale)), JSON.stringify(await report.sequenceFragment()));
  await report.close();
}

export async function captureRights(browser: Browser, reportFile: string, locale: Locale, outDirectory: string): Promise<void> {
  const report = await ReportPage.open(browser, reportFile, locale, REPORT_WINDOW);
  writeFileSync(join(outDirectory, captureFileName('rights', locale)), JSON.stringify(await report.rightsFragment()));
  await report.close();
}
