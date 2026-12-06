// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { ReportTitle } from '../../../../../src/report/pages/run-report/frame/ReportTitle';
import { titleViewOf } from '../../../../../src/report/pages/run-report/frame/title-view';
import { pageContextOf } from '../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../src/report/shell/start/take-over';

const served = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never, {}, { tagsAddress: null, served: true, site: false, file: false });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the title of the report, in components', () => {
  it('shuts its menu when the reader picks the service already shown, which has an address of its own, and leads nowhere', () => {
    const view = titleViewOf(
      true,
      'orders',
      [
        { index: 0, name: 'orders' },
        { index: 1, name: 'catalog' },
      ],
      [],
    );
    document.body.innerHTML = `<div class="rpt-title" id="rptTitle" data-screen="title"></div><script type="application/json" id="titleView">${JSON.stringify(view)}</script>`;
    takeOverScreens({ title: ReportTitle }, document, served);
    const before = location.href;

    document.getElementById('rptTitle')!.click();
    expect(document.getElementById('rptMenu')!.hidden).toBe(false);
    document.querySelector<HTMLElement>('.rpt-menu-item.on')!.click();

    expect(document.getElementById('rptMenu')!.hidden).toBe(true);
    expect(location.href).toBe(before);
  });
});
