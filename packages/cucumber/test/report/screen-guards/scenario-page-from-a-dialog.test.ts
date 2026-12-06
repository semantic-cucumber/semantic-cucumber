import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { renderFromModel } from '../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from './page-reading';

const frozenModel = (name: string): never => JSON.parse(fs.readFileSync(path.join(__dirname, 'models', name), 'utf8')) as never;

let page: OpenPage | undefined;
afterEach(async () => {
  await page?.close();
  page = undefined;
});

interface Closable {
  dispatchEvent(event: Event): boolean;
}

/** A browser fires `close` in a later task, the test page at once: what `close` undoes only shows when it comes later. */
function closingAsABrowserDoes(opened: OpenPage): void {
  const view = opened.document.defaultView as unknown as { HTMLDialogElement: { prototype: Closable }; Event: typeof Event; setTimeout: typeof setTimeout };
  const prototype = view.HTMLDialogElement.prototype;
  const dispatchNow = prototype.dispatchEvent;
  const deferred = new WeakSet<Event>();
  prototype.dispatchEvent = function dispatchCloseLater(this: Closable, event: Event): boolean {
    if (event.type !== 'close' || deferred.has(event)) return dispatchNow.call(this, event);
    view.setTimeout(() => {
      const later = new view.Event('close');
      deferred.add(later);
      dispatchNow.call(this, later);
    });
    return true;
  };
}

async function click(opened: OpenPage, selector: string): Promise<void> {
  const target = opened.document.querySelector<HTMLElement>(selector);
  if (target === null) throw new Error(`Nothing to click at ${selector}.`);
  target.click();
  await opened.settle();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await opened.settle();
}

async function explorerOf(model: string, view: string): Promise<OpenPage> {
  page = await openPage(renderFromModel(frozenModel(model), { locale: 'en' }));
  closingAsABrowserDoes(page);
  await click(page, '.tab[data-panel="p-search"]');
  await click(page, `#exploreSwitch [data-view="${view}"]`);
  return page;
}

function whereItLed(opened: OpenPage) {
  return {
    scenarioScreenShown: opened.document.getElementById('exploreScenario')?.hidden === false,
    boxOnThatScreen: opened.document.querySelector('#exploreScenario #usecaseBox') !== null,
    addressOfTheScenario: /explore=scenario&scenario=/.test(decodeURIComponent(opened.document.location.hash)),
  };
}

const onTheScenarioPage = { scenarioScreenShown: true, boxOnThatScreen: true, addressOfTheScenario: true };

describe('the button that opens the page of a scenario from a dialog showing its Box', () => {
  it('leads to the scenario from the Box of an incomplete scenario', async () => {
    const opened = await explorerOf('demo-shop-catalog.model.json', 'incomplete');
    await click(opened, '#exploreIncomplete .inc-box');
    await click(opened, '#incBoxPage');

    expect(whereItLed(opened)).toEqual(onTheScenarioPage);
  });

  it('leads to the scenario from the sheet of an event', async () => {
    const opened = await explorerOf('demo-shop-notifications.model.json', 'events');
    await click(opened, '#eventsList [data-event="OrderShipped"]');
    await click(opened, '#eventScenarioPage');

    expect(whereItLed(opened)).toEqual(onTheScenarioPage);
  });
});
