// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReportSettings } from '../../../../../src/report/pages/run-report/frame/ReportSettings';
import { settingsViewOf } from '../../../../../src/report/pages/run-report/frame/settings-view';
import { pageContextOf } from '../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../src/report/shell/start/take-over';

const served = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never, {}, { tagsAddress: null, served: true, site: false, file: false });

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('the gear of the report, in components', () => {
  it('keeps the port the reader typed once it is saved and the gear says so', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, text: async () => '' }));
    const view = settingsViewOf(['en', 'fr'], {}, { file: '~/settings.json', port: 4300 });
    document.body.innerHTML = `<div id="rptSettings" data-screen="settings"></div><script type="application/json" id="settingsView">${JSON.stringify(view)}</script>`;
    takeOverScreens({ settings: ReportSettings }, document, served);
    const port = document.getElementById('rptPort') as HTMLInputElement;

    port.value = '4400';
    document.getElementById('rptPortSave')!.click();
    await new Promise((settled) => setTimeout(settled));

    expect(document.getElementById('rptSettingsNote')!.textContent).toBe(createTranslator(CATALOGS.en, 'en')('settings.portSaved'));
    expect(port.value).toBe('4400');
  });
});
