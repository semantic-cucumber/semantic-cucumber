import type { Adapters } from '@semantic-cucumber/system/adapters';

/**
 * All a browser automation tool must offer for replay capture: run a script in the page,
 * optionally applied to one of the tool's element handles. Playwright (`locator.evaluate`),
 * Puppeteer (`elementHandle.evaluate`) and Selenium (`executeScript(script, element)`) all can.
 *
 * `functionSource` is the source of a JavaScript function; the adapter invokes it in the page with
 * the element as its single argument (or no argument) and returns its JSON-serializable result.
 */
export interface PageScripting<Element> {
  run<Result>(functionSource: string, element?: Element): Promise<Result>;

  /**
   * Optional, for outcome highlights: the elements a DOM projection selects, as one handle — or
   * undefined when the tool cannot resolve that kind of projection. Without it nothing is highlighted.
   */
  locate?(projection: Adapters.DomProjection): Element | undefined;

  /** Optional, with `locate`: runs the function once in the page with every element the handle designates. */
  runOnAll?<Result>(functionSource: string, elements: Element): Promise<Result>;
}
