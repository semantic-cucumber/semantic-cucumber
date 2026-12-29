// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { rrwebBundle } from '@semantic-cucumber/replay/internal';
import { h, render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { frontCapturesOf } from '../../../../../src/report/pages/run-report/front/captures';
import { CaptureCaption } from '../../../../../src/report/pages/run-report/front/pages/PagesGrid';
import type { ReportModel } from '../../../../../src/model/judgements/project/model';
import { PageContextRoot, pageContextOf, translatorOf } from '../../../../../src/report/shell/start/page-context';
import { teachFrameElement } from '../../../screen-guards/page-reading';

// The front's captures: a page as the run saw it rebuilt into a card, what says there is none, the caption's way back.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;
const translate = createTranslator(CATALOGS.en, 'en');
const words = { translate: translatorOf(translate as never, 'en'), translateKey: translate as never };
const capturedPage = (storefront.pages ?? []).find((page) => (page as { capture?: unknown }).capture) as { capture: { scenario: string; frame: number } };

afterEach(() => {
  render(null, document.body);
  document.body.innerHTML = '';
  delete (globalThis as { rrwebSnapshot?: unknown }).rrwebSnapshot;
});

const withRrweb = () => {
  teachFrameElement(window as never);
  (0, eval)(rrwebBundle());
};
const holder = () => {
  const element = document.createElement('div');
  document.body.append(element);
  return element;
};

describe('the captures of a front', () => {
  it('knows it can rebuild a capture only when the page carries rrweb', () => {
    const captures = frontCapturesOf(storefront, words);
    const without = captures.shown;
    withRrweb();

    expect([without, captures.shown]).toEqual([false, true]);
  });

  it('finds the frame a capture was taken on, and none for a scenario the run did not replay', () => {
    const captures = frontCapturesOf(storefront, words);

    expect(captures.frameAt(capturedPage.capture)).toMatchObject({ viewport: expect.any(Object) });
    expect(captures.frameAt({ scenario: 'nobody', frame: 0 })).toBeUndefined();
  });

  it('rebuilds a page into a card, shrunk to the card', () => {
    withRrweb();
    const card = holder();
    Object.defineProperty(card, 'clientWidth', { value: 320 });

    frontCapturesOf(storefront, words).mountShot(card, capturedPage.capture, true);
    const iframe = card.querySelector('iframe')!;
    const frame = frontCapturesOf(storefront, words).frameAt(capturedPage.capture)!;

    expect(iframe.style.transform).toBe(`scale(${320 / frame.viewport.width})`);
  });

  it('says a page has no capture where none can be rebuilt', () => {
    const card = holder();

    frontCapturesOf(storefront, words).mountShot(card, capturedPage.capture, false);

    expect(card.innerHTML).toBe(`<div class="fp-noshot" data-shown="noCapture">${translate('front.capture.none')}</div>`);
  });

  it('leaves an element without a frame of the run as it is', () => {
    withRrweb();
    const shot = holder();

    frontCapturesOf(storefront, words).mountElement(shot, { scenario: 'nobody', frame: 0 }, undefined);

    expect(shot.innerHTML).toBe('');
  });

  it('leads from a caption to its replay on its frame, and nowhere else', () => {
    const openCaptureReplay = vi.fn();
    const around = vi.fn();
    const container = holder();
    container.addEventListener('click', around);
    const caption = {
      scenario: 'a|b',
      frame: 3,
      failed: false,
      title: { key: 'front.capture.openReplay' },
      name: 'A scenario',
      when: { key: 'front.capture.atArrival' },
      failedLabel: null,
    };
    render(
      h(
        PageContextRoot.Provider,
        { value: pageContextOf('en', translate as never, { openCaptureReplay }) },
        h(CaptureCaption, { caption: caption as never, path: 'caption' }),
      ),
      container,
    );

    container.querySelector<HTMLElement>('.fp-origin')!.click();

    expect(openCaptureReplay.mock.calls).toEqual([['a|b', 3]]);
    expect(around).not.toHaveBeenCalled();
  });
});
