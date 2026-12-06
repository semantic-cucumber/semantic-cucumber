// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { CaptureLightbox } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/payload/CaptureLightbox';
import { PayloadDialog } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/payload/PayloadDialog';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';

const translate = createTranslator(CATALOGS.en, 'en');

type Viewed = HTMLDialogElement & { shownView?: unknown };

function openDialogs(): { readonly commands: PageCommands; readonly dialog: Viewed; readonly lightbox: HTMLDialogElement } {
  document.body.innerHTML =
    '<dialog class="sheet uc-dlg" id="ucPayloadDlg" data-screen="payload" data-screen-model></dialog><dialog class="uc-lightbox" id="ucLightboxDlg" data-screen="lightbox" data-screen-model></dialog>';
  const commands: PageCommands = {};
  takeOverScreens(
    { payload: PayloadDialog as never, lightbox: CaptureLightbox as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands }),
    {},
  );
  return { commands, dialog: document.getElementById('ucPayloadDlg') as Viewed, lightbox: document.getElementById('ucLightboxDlg') as HTMLDialogElement };
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector);
const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

const mail = {
  system: 'mail:outbox → orderShare',
  change: { kind: 'entries', count: 1 },
  description: 'the confirmation',
  example: { scenario: 'Place an order', feature: 'orders/place.feature' },
  producers: [
    { scenario: 'Place an order', feature: 'orders/place.feature' },
    { scenario: 'Reorder', feature: 'orders/reorder.feature' },
  ],
  capture: 'data:image/png;base64,AAAA',
  samples: ['plain text'],
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the dialog of the real payload', () => {
  it('draws its head with nothing open: its title, a button to close it, an empty body', () => {
    const { dialog } = openDialogs();

    expect([
      dialog.open,
      element('#ucPayloadDlg h4.uc-dlg-h')?.textContent,
      element('#ucPayloadClose')?.getAttribute('aria-label'),
      element('#ucPayloadBody')?.innerHTML,
    ]).toEqual([false, translate('dialog.payload'), translate('dialog.close'), '']);
  });

  it('shows each effect handed: its system, trunk then leaf, what changed, its description, where its example comes from', () => {
    const { commands, dialog } = openDialogs();

    commands.showPayload?.([mail]);

    expect(dialog.open).toBe(true);
    expect(clean(element('.uc-pl-i .uc-silent-sys')?.textContent)).toBe('mail:outbox → orderShare');
    expect(element('.uc-pl-i .uc-silent-leaf')?.textContent).toBe('orderShare');
    expect(element('.uc-pl-desc')?.textContent).toBe('the confirmation');
    expect(clean(element('.pl-prov')?.textContent)).toBe(`${translate('box.exampleFor')} Place an order orders/place.feature`);
    expect(Array.from(document.querySelectorAll('.pl-prov-more li')).map((item) => item.textContent)).toEqual(['Reorder']);
    expect(element('.uc-pl-i pre.uc-silent-p')?.textContent).toBe('plain text');
    expect((dialog.shownView as { effects: unknown[] }).effects).toHaveLength(1);
  });

  it('enlarges a capture on a click, and closes the enlargement on another', () => {
    const { commands, lightbox } = openDialogs();
    commands.showPayload?.([mail]);

    element('.uc-pl-capture img')!.click();
    expect([lightbox.open, element('#ucLightboxImg')?.getAttribute('src')]).toEqual([true, 'data:image/png;base64,AAAA']);
    lightbox.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(lightbox.open).toBe(false);
  });

  it('closes on its button, and on its backdrop but not inside', () => {
    const { commands, dialog } = openDialogs();
    commands.showPayload?.([mail]);

    element('.uc-pl-desc')!.click();
    expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(dialog.open).toBe(false);
    commands.showPayload?.([mail]);
    element('#ucPayloadClose')!.click();
    expect(dialog.open).toBe(false);
  });
});

describe('the detail of a message of the sequence, in the same dialog', () => {
  it('shows a request received and its answer, a dash for what is missing', () => {
    const { commands } = openDialogs();

    commands.showSequenceDetail?.({
      kind: 'entry',
      title: 'Place an order',
      sub: 'POST /orders',
      received: { key: 'sequence.requestReceived', params: { app: 'orders' } },
      request: '{ "id": 1 }',
      responseOf: { key: 'sequence.responseOf', params: { app: 'orders' } },
      response: null,
    });

    expect(clean(element('.seq-d-title')?.textContent)).toBe('Place an order POST /orders');
    expect(element('pre.seq-d-pre')?.textContent).toBe('{ "id": 1 }');
    expect(element('.seq-detail > div.muted:last-child')?.textContent).toBe('—');
  });

  it('shows the rows a call wrote as a table', () => {
    const { commands } = openDialogs();

    commands.showSequenceDetail?.({
      kind: 'rows',
      title: 'orders',
      summary: { key: 'sequence.rowsWritten', params: { count: 1 } },
      table: { kind: 'table', transposed: false, headers: [], columns: ['id'], rows: [[{ text: '1' }]] },
    });

    expect(element('.uc-pl-i .uc-silent-sys')?.textContent).toBe('orders');
    expect(element('table.tbl td')?.textContent).toBe('1');
  });

  it('shows the effects a step checked as the payload dialog does', () => {
    const { commands } = openDialogs();

    commands.showSequenceDetail?.({ kind: 'effects', payloads: [mail] });

    expect(element('.uc-pl-desc')?.textContent).toBe('the confirmation');
  });

  it('shows a span by its attributes, or says it carries none', () => {
    const { commands } = openDialogs();
    const span = {
      kind: 'span',
      title: { list: ['db', 'insert'], as: 'dots' },
      target: 'orders',
      declared: null,
      meta: { list: ['status ok'], as: 'dots' },
    };

    commands.showSequenceDetail?.({ ...span, attributes: [['db.table', 'orders']], empty: null });
    expect(Array.from(document.querySelectorAll('.seq-d-row')).map((row) => row.textContent)).toEqual(['db.tableorders']);
    commands.showSequenceDetail?.({ ...span, attributes: [], empty: { key: 'sequence.noPayload' } });
    expect(element('.seq-detail > div.muted:last-child')?.textContent).toBe(translate('sequence.noPayload'));
  });
});
