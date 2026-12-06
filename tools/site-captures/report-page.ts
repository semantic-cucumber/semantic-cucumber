import { pathToFileURL } from 'node:url';

import type { Browser, BrowserContextOptions, Locator, Page } from '@playwright/test';

import type { Locale } from '../../packages/cucumber/src/i18n';
import { exportFragment, type ReportFragment } from './report-fragment';

/** A report opened in its own browser context, driven the way a reader would. */
export class ReportPage {
  readonly page: Page;

  private constructor(page: Page) {
    this.page = page;
  }

  static async open(browser: Browser, reportFile: string, locale: Locale, options: BrowserContextOptions = {}): Promise<ReportPage> {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
    const page = await context.newPage();
    await page.goto(`${pathToFileURL(reportFile).href}#lang=${locale}`);
    return new ReportPage(page);
  }

  /** By its message key: its name changes with the language. */
  async openTab(tab: 'explorer' | 'rights'): Promise<void> {
    await this.page.locator(`button:has([data-i18n="tab.${tab}"])`).first().click();
  }

  /** Explorer › Scenario, the scenario of the use case picked in the tree of the domains. */
  async exploreScenario(useCase: string, scenario: string): Promise<void> {
    await this.openTab('explorer');
    await this.page.locator('#exploreSwitch [data-view="scenario"]').click();
    await this.page.locator('#scnTreeFilter').fill(useCase);
    await this.page.locator('#scnTree .tree-scn').filter({ hasText: scenario }).first().click();
  }

  /** The drawing alone, without the hints around it that only make sense inside the report. */
  async showScenarioAs(view: 'box' | 'sequence'): Promise<Locator> {
    await this.page.locator(`#ucViewSwitch [data-view="${view}"]`).click();
    const drawing = this.page.locator(view === 'box' ? '#usecaseBox .uc-stage' : '#usecaseBox svg.seq-svg');
    await drawing.waitFor();
    return drawing;
  }

  /** The sequence diagram of the scenario on screen, with the dialog of every arrow. */
  async sequenceFragment(): Promise<ReportFragment> {
    return exportFragment(this.page, await this.showScenarioAs('sequence'), '.seq-hit');
  }

  /** The use case of the scenario on screen, with the payload dialog of every box that has one. */
  async useCaseFragment(): Promise<ReportFragment> {
    const view = await this.showScenarioAs('box');
    return exportFragment(this.page, view, '.uc-card-cl', { remove: ['.uc-core-hint'], fixedLayout: true });
  }

  /** The rights matrix, each row opening the sheet of its action as in the report. */
  async rightsFragment(): Promise<ReportFragment> {
    await this.openTab('rights');
    await this.page.locator('#rightsSwitch [data-view="table"]').click();
    return exportFragment(this.page, this.page.locator('#viewTable'), '[data-name]', {
      // The legend lists every mark the report knows; the cells show the few that matter here.
      remove: ['.legend'],
      dialog: '#detail',
      sameDetailFor: 'data-name',
    });
  }

  async close(): Promise<void> {
    await this.page.context().close();
  }
}
