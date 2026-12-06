// @vitest-environment happy-dom
import { OPEN_POPOVER_ATTRIBUTE } from '@semantic-cucumber/replay/snapshot-restore';
import { describe, expect, it } from 'vitest';
import { reopenTopLayer } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/reopen-top-layer';

type Serialized = { attributes: Record<string, unknown> };

/**
 * A rebuilt page whose dialogs and popovers note, in `opened`, how they are opened and settled, and the attributes
 * rrweb kept of each node (happy-dom has no popover, nor any layout).
 */
function rebuiltPage(html: string, opened: string[], serialized: Record<string, Serialized['attributes']> = {}) {
  const page = document.implementation.createHTMLDocument('rebuilt');
  page.body.innerHTML = html;
  const metas = new Map<Node, Serialized>();
  for (const element of Array.from(page.body.querySelectorAll<HTMLElement>('[id]'))) {
    metas.set(element, { attributes: serialized[element.id] ?? {} });
    const kind = element.getAttribute('popover');
    Object.assign(element, {
      showPopover: () => opened.push(`popover ${element.id}${element.getAttribute('popover') !== kind ? ` made ${element.getAttribute('popover')}` : ''}`),
      showModal: () => opened.push(`modal ${element.id}${element.hasAttribute('open') ? ' still open' : ''}`),
      getAnimations: () => [{ finish: () => opened.push(`settled ${element.id}${element.style.getPropertyValue('left') ? ' in place' : ''}`) }],
    });
  }
  return { page, mirror: { getMeta: (node: Node) => metas.get(node) ?? null } };
}

const opening = (steps: string[]) => steps.filter((step) => !step.startsWith('settled'));
const mark = (place = '') => `${OPEN_POPOVER_ATTRIBUTE}="${place}"`;

describe('a rebuilt page reopening what the browser showed on top', () => {
  it('opens its modal dialogs first, then its popovers: opening a modal closes the popovers already open', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(
      `<div id="saved" popover="manual" ${mark('900 10 200 40 0')}></div>
       <dialog id="confirm" open rr_open_mode="modal"><div id="choices" popover ${mark('400 300 120 80 1')}></div></dialog>`,
      opened,
    );

    reopenTopLayer(page, mirror);

    expect(opening(opened)).toEqual(['modal confirm', 'popover saved', 'popover choices']);
  });

  it('opens its popovers from the lowest to the one drawn on top, whatever their order in the page', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<div id="submenu" popover="manual" ${mark('100 100 200 100 1')}></div><div id="menu" popover="manual" ${mark('150 50 200 300 0')}></div>`, opened);

    reopenTopLayer(page, mirror);

    expect(opening(opened)).toEqual(['popover menu', 'popover submenu']);
  });

  it('opens a second menu of the kind that closes the others as one that does not: which opened which is lost', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<div id="menu" popover ${mark('0 0 100 100 0')}></div><div id="submenu" popover="auto" ${mark('100 0 100 100 1')}></div>`, opened);

    reopenTopLayer(page, mirror);

    expect(opening(opened)).toEqual(['popover menu', 'popover submenu made manual']);
  });

  it('pins each popover where the capture saw it drawn, before settling it, whatever placed it in the app', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<div id="menu" popover ${mark('1036.5 489 162 40 0')}></div>`, opened);

    reopenTopLayer(page, mirror);
    const style = page.getElementById('menu')!.style;

    expect([style.getPropertyValue('position'), style.getPropertyValue('left'), style.getPropertyValue('top'), style.getPropertyValue('width'), style.getPropertyValue('height')]).toEqual([
      'fixed',
      '1036.5px',
      '489px',
      '162px',
      '40px',
    ]);
    expect(style.getPropertyPriority('left')).toBe('important');
    expect(opened).toEqual(['popover menu', 'settled menu in place']);
  });

  it('scrolls what a popover had scrolled again: rrweb scrolled it while it was closed, which moves nothing', () => {
    const { page, mirror } = rebuiltPage(`<div id="menu" popover ${mark('0 0 100 100 0')}><ul id="options"></ul></div>`, [], {
      options: { rr_scrollTop: 600, rr_scrollLeft: 20 },
    });

    reopenTopLayer(page, mirror);
    const options = page.getElementById('options')!;

    expect([options.scrollTop, options.scrollLeft]).toEqual([600, 20]);
  });

  it('settles where its app ends it, without pinning it, a popover captured while it still moved, in its rank', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<div id="menu" popover ${mark('1')}></div><div id="notice" popover="manual" ${mark('0 0 10 10 0')}></div>`, opened);

    reopenTopLayer(page, mirror);

    expect(opened).toEqual(['popover notice', 'settled notice in place', 'popover menu', 'settled menu']);
  });

  it('opens without pinning the popovers of a capture that kept no place, as it was opened before', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<div id="menu" popover ${mark()}></div><div id="other" popover ${mark()}></div>`, opened);

    reopenTopLayer(page, mirror);

    expect(opened).toEqual(['popover menu', 'settled menu', 'popover other', 'settled other']);
  });

  it('leaves as rebuilt a dialog that was open without being modal, and a popover that was closed', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<dialog id="note" open rr_open_mode="non-modal"></dialog><div id="menu" popover></div>`, opened);

    reopenTopLayer(page, mirror);

    expect(opened).toEqual([]);
  });

  it('opens the others when one cannot be opened', () => {
    const opened: string[] = [];
    const { page, mirror } = rebuiltPage(`<div id="first" popover ${mark('0 0 1 1 0')}></div><div id="second" popover="manual" ${mark('5 5 1 1 1')}></div>`, opened);
    Object.assign(page.getElementById('first')!, {
      showPopover: () => {
        throw new DOMException('Invalid on popover elements which aren’t already in the document', 'InvalidStateError');
      },
    });

    reopenTopLayer(page, mirror);

    expect(opening(opened)).toEqual(['popover second']);
  });

  it('leaves a modal dialog open as rebuilt when it cannot be opened as a modal', () => {
    const { page, mirror } = rebuiltPage(`<dialog id="confirm" open rr_open_mode="modal"></dialog>`, []);
    Object.assign(page.getElementById('confirm')!, {
      showModal: () => {
        throw new DOMException('The dialog is not connected', 'InvalidStateError');
      },
    });

    reopenTopLayer(page, mirror);

    expect(page.getElementById('confirm')!.hasAttribute('open')).toBe(true);
  });

  it('gives the focus back to the report, which a modal takes when it opens', () => {
    const { page, mirror } = rebuiltPage(`<dialog id="confirm" open rr_open_mode="modal"></dialog>`, []);
    const reader = document.body.appendChild(document.createElement('button'));
    reader.focus();
    Object.assign(page.getElementById('confirm')!, { showModal: () => reader.blur() });

    reopenTopLayer(page, mirror, document);

    expect(document.activeElement).toBe(reader);
  });
});
