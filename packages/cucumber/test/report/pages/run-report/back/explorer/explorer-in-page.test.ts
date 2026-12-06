import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage } from '../../../../screen-guards/page-reading';

const here = path.dirname(fileURLToPath(import.meta.url));
const modelOf = (name: string) => JSON.parse(fs.readFileSync(path.join(here, '../../../..', `screen-guards/models/${name}.model.json`), 'utf8'));
const text = (document: Document, selector: string) => document.querySelector(selector)?.textContent?.replace(/\s+/gu, ' ').trim();

describe('the explorer in its page, its state held by its store', () => {
  it('lights the Box of the scenario a click in the tree shows, from the step that performs its use case', async () => {
    const page = renderFromModel(modelOf('demo-shop-orders'), { locale: 'en' });
    const { document, close, settle } = await openPage(page, 'http://localhost/#explore=scenario&scenario=ordering/cancel-order.feature:12');

    document.querySelector<HTMLElement>('#scnTree .tree-scn[aria-current="false"]')!.click();
    await settle();
    const { MouseEvent: PageMouseEvent } = document.defaultView as unknown as { MouseEvent: typeof MouseEvent };
    document.querySelector('#ucScript .gk-line[data-core]')!.dispatchEvent(new PageMouseEvent('mouseenter'));

    expect(document.querySelector('#usecaseBox #ucCore')?.classList.contains('lit')).toBe(true);
    await close();
  });

  it('shows the scenarios of the event an address names, on the scenario it names among them', async () => {
    const page = renderFromModel(modelOf('demo-shop-notifications'), { locale: 'en' });
    const { document, close } = await openPage(
      page,
      'http://localhost/#explore=scenario&event=OrderConfirmed&scenario=notification/notify-customer.feature:34',
    );

    const shown = [text(document, '#ucActionLabel'), text(document, '#ucScenarioMenu .uc-opt-scn.on .uc-opt-name')];

    expect(shown).toEqual(['OrderConfirmed', 'A confirmation without customer is ignored']);
    await close();
  });

  it('keeps its pickers on its own choice while a sheet borrows its Box', async () => {
    const page = renderFromModel(modelOf('demo-shop-orders'), { locale: 'en' });
    const { document, close } = await openPage(page, 'http://localhost/#explore=scenario&scenario=ordering/cancel-order.feature:12');
    const before = text(document, '#ucScenarioLabel');
    const lend = (document.defaultView as unknown as { showScenarioBoxIn: (key: string, container: Element) => () => void }).showScenarioBoxIn;

    lend('ordering/cancel-order.feature:21|Support cancels the order of a customer', document.body.appendChild(document.createElement('div')));

    expect([before, text(document, '#ucScenarioLabel')]).toEqual([
      'HTTP The customer cancels their order, its stock goes back to inventory',
      'HTTP The customer cancels their order, its stock goes back to inventory',
    ]);
    await close();
  });

  it("names the explorer's own source on a front, whose scenarios are lent to its own detail", async () => {
    const storefront = modelOf('demo-shop-storefront');
    const played = (storefront.actions as { name: string; domain: string }[]).filter((action) =>
      (storefront.scenarios as { actions: string[] }[]).some((scenario) => scenario.actions.includes(action.name)),
    );
    const firstDomain = played.map((action) => action.domain).sort()[0];
    const firstAction = played
      .filter((action) => action.domain === firstDomain)
      .map((action) => action.name)
      .sort()[0];
    const { document, close } = await openPage(renderFromModel(storefront, { locale: 'en' }));

    expect(text(document, '#ucActionLabel')).toBe(firstAction);
    await close();
  });

  it('comes back to the scenario it showed once a sheet gives back the Box it borrowed', async () => {
    const page = renderFromModel(modelOf('demo-shop-orders'), { locale: 'en' });
    const { document, close } = await openPage(page, 'http://localhost/#explore=scenario&scenario=ordering/cancel-order.feature:12');
    const before = text(document, '#ucHead .scn-lede');
    const lend = (document.defaultView as unknown as { showScenarioBoxIn: (key: string, container: Element) => () => void }).showScenarioBoxIn;
    const sheet = document.body.appendChild(document.createElement('div'));

    const giveBack = lend('ordering/cancel-order.feature:21|Support cancels the order of a customer', sheet);
    giveBack();

    expect([before, text(document, '#ucHead .scn-lede')]).toEqual([
      'The customer cancels their order, its stock goes back to inventory',
      'The customer cancels their order, its stock goes back to inventory',
    ]);
    await close();
  });

  it('opens a scenario as it went on one stack of a run on several, its address naming the stack', async () => {
    const shipping = modelOf('demo-shop-shipping');
    const matrix = { stacks: ['postgres', 'mysql'], scenarios: {}, divergent: [], played: { postgres: 13, mysql: 13 }, filters: {} };
    const onStacks = { ...shipping, execution: { ...shipping.execution, matrix } };
    const { document, close, settle } = await openPage(renderFromModel(onStacks, { locale: 'en' }));
    const wayReport = (document.defaultView as unknown as { wayReport: { openOnStack: (key: string, stack: string) => void } }).wayReport;

    wayReport.openOnStack('shipping/delivery.feature:10|The carrier reports a parcel delivered', 'mysql');
    await settle();

    expect(document.defaultView!.location.hash).toContain('stack=mysql');
    await close();
  });
});

