// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { BoxFrame } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/BoxFrame';
import { NO_NAVIGATION, type PageCommands } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../../../../../src/report/shell/start/take-over';

// The frame of the explorer's drawing: happy-dom lays nothing out, so the frame's sizes are given.
const translate = createTranslator(CATALOGS.en, 'en') as Translate;
let wiresDrawn = 0;

afterEach(() => {
  render(null, document.getElementById('boxFit')!);
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve));
};

function sized(element: Element, sizes: Record<string, number>): void {
  for (const [name, value] of Object.entries(sizes)) Object.defineProperty(element, name, { configurable: true, value });
}

function spanning(element: Element, left: number, right: number): void {
  element.getBoundingClientRect = () => ({ left, right, top: 0, bottom: 10, width: right - left, height: 10, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
}

/** A drawing of `width` in a frame 1 000 wide, its cards spanning what is given. */
async function framed(width: number, cards: readonly (readonly [number, number])[] = []): Promise<HTMLElement> {
  wiresDrawn = 0;
  document.body.innerHTML = `<div class="box-fit" id="boxFit" hidden data-screen="boxFrame" data-screen-model></div><div id="usecaseBox"><div id="ucStage">${cards
    .map(() => '<div class="uc-card"></div>')
    .join('')}</div></div>`;
  const frame = document.getElementById('usecaseBox')!;
  sized(frame, { scrollWidth: width, clientWidth: 1000, scrollHeight: 400, clientHeight: 400 });
  spanning(frame, 0, 1000);
  frame.querySelectorAll('.uc-card').forEach((card, i) => spanning(card, cards[i]![0], cards[i]![1]));
  const commands: PageCommands = { drawBoxWires: () => (wiresDrawn += 1) };
  takeOverScreens(
    { boxFrame: BoxFrame as Screen<never> },
    document,
    pageContextOf('en', translate, {}, undefined, { navigation: NO_NAVIGATION, commands }),
    {},
  );
  await settle();
  return frame;
}

const shown = (id: string) => !(document.getElementById(id) as HTMLElement).hidden;

describe('the frame of the explorer drawing', () => {
  it('stays hidden while the drawing fits its frame', async () => {
    await framed(1000, [[10, 300]]);

    expect([shown('boxFit'), document.getElementById('usecaseBox')!.classList.contains('pannable')]).toEqual([false, false]);
  });

  it('tells how many cards lie beyond the right edge, and offers to fit the drawing', async () => {
    const frame = await framed(1800, [
      [10, 300],
      [900, 1200],
      [1400, 1700],
    ]);

    expect([shown('boxFit'), shown('boxMore'), document.getElementById('boxMore')!.textContent, shown('boxFitBtn'), shown('boxRealSize')]).toEqual([
      true,
      true,
      '→ 2 more cards to the right',
      true,
      false,
    ]);
    expect([frame.classList.contains('more-right'), frame.classList.contains('pannable')]).toEqual([true, true]);
  });

  it('shows itself when fitting is all it offers, no card hidden to the right', async () => {
    await framed(2000);

    expect([shown('boxFit'), shown('boxMore'), shown('boxFitBtn')]).toEqual([true, false, true]);
  });

  it('fits the drawing to the width of its frame, its wires drawn again, then brings it back to real size', async () => {
    const frame = await framed(2000);
    const stage = document.getElementById('ucStage')!;

    document.getElementById('boxFitBtn')!.click();
    await settle();
    const fitted = [stage.style.zoom, shown('boxFitBtn'), shown('boxRealSize'), wiresDrawn];
    document.getElementById('boxRealSize')!.click();
    await settle();

    expect(fitted).toEqual(['0.5', false, true, 1]);
    expect([stage.style.zoom, shown('boxRealSize'), wiresDrawn, frame.scrollLeft]).toEqual(['', false, 2, 0]);
  });

  it('pans the drawing by its background, never by a card one can click', async () => {
    const frame = await framed(2000);
    const card = document.createElement('div');
    card.dataset.pl = '';
    frame.append(card);

    card.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    const byCard = frame.classList.contains('panning');
    frame.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    const byBackground = frame.classList.contains('panning');
    window.dispatchEvent(new MouseEvent('mouseup'));

    expect([byCard, byBackground, frame.classList.contains('panning')]).toEqual([false, true, false]);
  });
});
