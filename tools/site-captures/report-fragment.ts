import type { Locator, Page } from '@playwright/test';

import { isDocumentRule, matchableSelector, rescopeDocumentRules } from './fragment-css';

/** A view of the report, alive outside it: its markup, what each clickable part opens, and its styles. */
export interface ReportFragment {
  readonly html: string;
  /** The dialog each `[data-detail]` element opens, by the index it carries. */
  readonly details: readonly string[];
  readonly css: string;
  /**
   * The size the report laid the view out at, when its parts are placed in pixels (the use case's
   * wires): the site scales it as one block instead of letting it reflow.
   */
  readonly size?: { readonly width: number; readonly height: number };
}

export interface ExportOptions {
  /** Parts that only make sense inside the report, removed from the export. */
  readonly remove?: readonly string[];
  readonly fixedLayout?: boolean;
  /** The dialog the report opens for a click; the payload dialog by default. */
  readonly dialog?: string;
  /** An attribute whose equal values open the same dialog: it is captured once, then shared. */
  readonly sameDetailFor?: string;
}

const PAYLOAD_DIALOG = '#ucPayloadDlg';

/**
 * Clicks every clickable part of `view` the way a reader would, and keeps the dialog the report
 * fills for it: the site shows the report's own rendering, never a second one.
 */
export async function exportFragment(
  page: Page,
  view: Locator,
  clickable: string,
  options: ExportOptions = {},
): Promise<ReportFragment> {
  const parts = view.locator(clickable);
  const details: string[] = [];
  const detailByKey = new Map<string, number>();
  for (let index = 0; index < (await parts.count()); index += 1) {
    const part = parts.nth(index);
    const key = options.sameDetailFor ? await part.getAttribute(options.sameDetailFor) : null;
    const known = key === null ? undefined : detailByKey.get(key);
    const detail = known ?? (await captureDialog(page, part, options.dialog ?? PAYLOAD_DIALOG, details));
    if (detail === undefined) continue;
    if (key !== null) detailByKey.set(key, detail);
    await part.evaluate((element, value) => element.setAttribute('data-detail', String(value)), detail);
  }

  const html = await view.evaluate((element, remove) => {
    const copy = element.cloneNode(true) as Element;
    remove.forEach((selector) => copy.querySelectorAll(selector).forEach((part) => part.remove()));
    // The payloads are already in the dialogs: carried twice, they would double the file.
    copy.querySelectorAll('[data-pl]').forEach((part) => part.removeAttribute('data-pl'));
    return copy.outerHTML;
  }, options.remove ?? []);
  const box = options.fixedLayout ? await view.boundingBox() : null;
  const size = box ? { width: Math.ceil(box.width), height: Math.ceil(box.height) } : undefined;
  return { html, details, css: await stylesOf(page, html + details.join('')), ...(size ? { size } : {}) };
}

// The index of the dialog the click opened, kept in `details`; undefined when it opened none.
async function captureDialog(page: Page, part: Locator, dialogSelector: string, details: string[]): Promise<number | undefined> {
  await part.click();
  const dialog = page.locator(`${dialogSelector}[open]`);
  if (!(await dialog.isVisible())) return undefined;
  details.push(await dialog.evaluate((element) => element.outerHTML.replace(/\sopen(="")?/, '')));
  await dialog.evaluate((element) => (element as HTMLDialogElement).close());
  return details.length - 1;
}

// The page knows the rules and can match them; deciding what a rule's selector means is ours.
async function stylesOf(page: Page, markup: string): Promise<string> {
  const rules = await page.evaluate(() =>
    [...document.styleSheets].flatMap((sheet) =>
      [...sheet.cssRules].filter((rule) => rule instanceof CSSStyleRule).map((rule) => ({
        selector: (rule as CSSStyleRule).selectorText,
        text: rule.cssText,
      })),
    ),
  );
  const candidates: string[][] = rules.map((rule) =>
    isDocumentRule(rule.selector) ? ['*'] : rule.selector.split(',').map(matchableSelector),
  );
  const used = await page.evaluate(matchingRules, { markup, candidates });
  return rules.filter((_rule, index) => used[index]).map((rule) => rescopeDocumentRules(rule.text)).join('\n');
}

// Runs in the page, on a hidden copy of the fragment: which rules style one of its elements.
function matchingRules({ markup, candidates }: { markup: string; candidates: string[][] }): boolean[] {
  const sample = document.createElement('div');
  sample.hidden = true;
  sample.innerHTML = markup;
  document.body.append(sample);
  const used = candidates.map((selectors) =>
    selectors.some((selector) => {
      try {
        return selector === '*' || sample.querySelector(selector) !== null;
      } catch {
        return false;
      }
    }),
  );
  sample.remove();
  return used;
}
