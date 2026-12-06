import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderFromModel } from '../../../../../../../../../src/report/pages/run-report/document/render-report';
import { openPage } from '../../../../../../../screen-guards/page-reading';

// The Box in the report's page: the explorer chooses its scenario and its view.
const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../../../../..', 'screen-guards/models/demo-shop-storefront.model.json'), 'utf8'));

describe('the Box of the explorer, in its page', () => {
  it("links the steps of a front's scenario to its Box once the reader turns its detail to the Box", async () => {
    const { document, close, settle } = await openPage(renderFromModel(storefront, { locale: 'en' }));
    const linkedUnderTheReplay = document.querySelectorAll('#ucScript .gk-line.gk-linked').length;

    document.querySelector<HTMLElement>('#ucViewSwitch [data-view="box"]')!.click();
    await settle();

    expect([linkedUnderTheReplay, document.querySelectorAll('#ucScript .gk-line.gk-linked').length > 0]).toEqual([0, true]);
    await close();
  });
});
