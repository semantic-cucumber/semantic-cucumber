import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * The report of demo-shop-orders in English, as the browser downloaded it before the report was written in components (commit 2732d503): rendered by
 * `renderFromModel(model, { locale: 'en' })` from the model below, its UTF-8 bytes compressed by Node's `gzipSync` at
 * its default level. Measured once at that commit; the page then held 1,405,948 characters.
 */
const GZIPPED_BEFORE_COMPONENTS = 335_453;
// A watch on a drift, not a cap: a small sign that helps the reader is worth a few bytes (26/11, 27/11, 28/11, 02/12: what the two counts of a page are made of).
// The two thousandths above fifteen hundredths are the zlib of Node 26, which compresses the same page to 335 bytes more than the one of Node 24, and Preact 10.29.
const ALLOWED_GROWTH = 0.152;

describe("the report's weight as downloaded", () => {
  it('stays within about fifteen hundredths of the page before the components, compressed', () => {
    const model = JSON.parse(fs.readFileSync(path.join(here, '../../../screen-guards/models/demo-shop-orders.model.json'), 'utf8')) as ReportModel;
    const page = renderFromModel(model, { locale: 'en' });

    expect(gzipSync(Buffer.from(page)).length).toBeLessThanOrEqual(Math.floor(GZIPPED_BEFORE_COMPONENTS * (1 + ALLOWED_GROWTH)));
  });
});
