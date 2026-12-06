import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderFromModel } from '../../../../../../../src/report/pages/run-report/document/render-report';
import { openPage } from '../../../../../screen-guards/page-reading';

// The holes' window in the report's page: the page and its checks open it by the window's function.
const here = path.dirname(fileURLToPath(import.meta.url));
const shipping = JSON.parse(fs.readFileSync(path.join(here, '../../../../..', 'screen-guards/models/demo-shop-shipping.model.json'), 'utf8'));

describe("the holes' window, in its page", () => {
  it('opens on the page’s call, its holes listed', async () => {
    const { document, close, settle } = await openPage(renderFromModel(shipping, { locale: 'en' }));

    (document.defaultView as unknown as { openHoles: () => void }).openHoles();
    await settle();

    expect([(document.getElementById('holesOverlay') as HTMLDialogElement).open, document.querySelector('#holesBody')?.childElementCount !== 0]).toEqual([
      true,
      true,
    ]);
    await close();
  });
});
