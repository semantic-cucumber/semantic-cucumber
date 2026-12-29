// @vitest-environment happy-dom
// @vitest-environment-options { "settings": { "enableIframePageLoading": true, "disableCSSFileLoading": true, "handleDisabledFileLoadingAsSuccess": true } }
// A test ends before the frames of its replay have loaded their stylesheets: happy-dom would then report each of them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { rrwebBundle } from '@semantic-cucumber/replay/internal';
import { h, render } from 'preact';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { PageContextRoot, pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import { ReplayPlayer } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/ReplayPlayer';
import type { ReplayScenario } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-reading';
import { teachFrameElement } from '../../../../../../../screen-guards/page-reading';

// The replay's player as the reader uses it: opened on a frame, played and paused, stepped by the keyboard, left.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) =>
  scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;
const byScenario = (storefront.execution as never as { byScenario: Record<string, { replay?: { frames: unknown[] } }> }).byScenario;
const replayed = storefront.scenarios.find((scenario) => (byScenario[runKeyOf(scenario)]?.replay?.frames.length ?? 0) > 3) as ReplayScenario;
const accountMenu = storefront.scenarios.find((scenario) => scenario.scenario === "The account menu offers the customer's pages and signing out") as ReplayScenario;
const framesOf = (scenario: ReplayScenario) => byScenario[runKeyOf(scenario)]!.replay!.frames.length;
const translate = createTranslator(CATALOGS.en, 'en');

beforeAll(() => {
  teachFrameElement(window as never);
  (0, eval)(rrwebBundle());
});

const mounted: HTMLElement[] = [];

// Each player unmounted where it was drawn: left mounted, what it still played went on into the next test.
afterEach(() => {
  for (const container of mounted.splice(0)) render(null, container);
  document.body.innerHTML = '';
});

function player(scenario: ReplayScenario, startFrame = 0, model: ReportModel = storefront, onSeeBox = () => undefined): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  mounted.push(container);
  render(h(PageContextRoot.Provider, { value: pageContextOf('en', translate as never) }, h(ReplayPlayer, { model, scenario, startFrame, onSeeBox })), container);
  return container;
}

const element = (root: ParentNode, selector: string) => root.querySelector<HTMLElement>(selector)!;
const position = (root: ParentNode) => element(root, '#rpPos').textContent;
const key = (name: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

describe('the replay player', () => {
  it('opens on its first frame under its poster', () => {
    const root = player(replayed);

    expect([position(root), element(root, '#rpPoster').hidden, element(root, '#rpPoster').classList.contains('rp-poster-paused')]).toEqual([
      `1 / ${framesOf(replayed)}`,
      false,
      false,
    ]);
  });

  it('opens paused on the frame a capture led to', () => {
    const root = player(replayed, 2);

    expect([position(root), element(root, '#rpPoster').classList.contains('rp-poster-paused')]).toEqual([`3 / ${framesOf(replayed)}`, true]);
  });

  // The actor signed in through the app before its first gesture: those frames are passed, the act starts after them.
  describe('of a scenario that starts with a sign-in', () => {
    const signingInFirst = (): { readonly model: ReportModel; readonly frames: number } => {
      const run = byScenario[runKeyOf(replayed)]!;
      // The act opens its page: its navigation is typed in a new tab.
      const opening = (frame: unknown) => ({ ...(frame as object), gesture: { verb: 'navigate', value: 'http://localhost:4300/cart' } });
      const frames = run.replay!.frames.map((frame, index) => (index < 2 ? { ...(frame as object), signingIn: 'customer' } : index === 2 ? opening(frame) : frame));
      const model = { ...storefront, execution: { ...storefront.execution, byScenario: { ...byScenario, [runKeyOf(replayed)]: { ...run, replay: { ...run.replay, frames } } } } } as never as ReportModel;
      return { model, frames: frames.length - 2 };
    };

    it('opens on the first frame of the act under its poster, a new tab whose address is still empty', () => {
      const { model, frames } = signingInFirst();
      const root = player(replayed, 0, model);

      expect([position(root), element(root, '#rpPoster').hidden, element(root, '#rpPoster').classList.contains('rp-poster-paused')]).toEqual([`1 / ${frames}`, false, false]);
      expect([element(root, '#rpAddressText').textContent, element(root, '#rpFrame iframe').getAttribute('srcdoc') !== null]).toEqual(['', true]);
    });

    // Bob signs in after the first Then: who signs in is told over that Then, and goes as soon as the reader moves.
    describe('told in the middle of the scenario', () => {
      const anotherActorTakesOver = (): ReportModel => {
        const run = byScenario[runKeyOf(replayed)]!;
        const frames = run.replay!.frames.map((frame, index) => (index === 2 ? { ...(frame as object), signingIn: 'Bob' } : frame));
        return { ...storefront, execution: { ...storefront.execution, byScenario: { ...byScenario, [runKeyOf(replayed)]: { ...run, replay: { ...run.replay, frames } } } } } as never as ReportModel;
      };
      const told = (root: ParentNode) => root.querySelectorAll('.rp-sign-in').length;

      beforeAll(() => {
        (Element.prototype as { animate?: unknown }).animate ??= () => ({ cancel: () => undefined });
      });

      it('is told when the reader steps on from the Then before it', () => {
        const root = player(replayed, 1, anotherActorTakesOver());
        element(root, '#rpNext').click();

        expect([told(root), position(root)]).toEqual([1, '2 / 4']);
      });

      it('goes when the reader steps back meanwhile', () => {
        const root = player(replayed, 1, anotherActorTakesOver());
        element(root, '#rpNext').click();
        element(root, '#rpPrev').click();

        expect(told(root)).toBe(0);
      });

      it('is skipped by a second press, which reaches the frame after it', () => {
        const root = player(replayed, 1, anotherActorTakesOver());
        element(root, '#rpNext').click();
        element(root, '#rpNext').click();

        expect([told(root), position(root)]).toEqual([0, '3 / 4']);
      });
    });

    it('goes back no further than the first frame of the act', () => {
      const { model, frames } = signingInFirst();
      const root = player(replayed, 3, model);
      element(root, '#rpPrev').click();
      element(root, '#rpPrev').click();
      element(root, '#rpPrev').click();

      expect(position(root)).toBe(`1 / ${frames}`);
    });
  });

  it('opens on its first frame when the frame asked lies beyond its last', () => {
    const root = player(replayed, 99);

    expect(position(root)).toBe(`1 / ${framesOf(replayed)}`);
  });

  it('says what pressing its button will do, playing or paused', () => {
    const root = player(replayed);
    const play = element(root, '#rpPlay');

    play.click();
    const playing = [play.classList.contains('rp-playing'), play.getAttribute('aria-label')];
    play.click();

    expect(playing).toEqual([true, translate('replay.pause')]);
    expect([play.classList.contains('rp-playing'), play.getAttribute('aria-label')]).toEqual([false, translate('replay.play')]);
  });

  it('steps back and forth with the arrows, while it is on screen, and no longer once it has left', () => {
    const root = player(replayed, 2);
    Object.defineProperty(element(root, '#rpPlayer'), 'offsetParent', { get: () => document.body });

    key('ArrowLeft');
    const back = position(root);
    render(null, root);
    key('ArrowLeft');

    expect(back).toBe(`2 / ${framesOf(replayed)}`);
    expect(root.innerHTML).toBe('');
  });

  it('says a scenario has no replay, and leads to its Box', () => {
    const onSeeBox = vi.fn();
    const without = { ...storefront, execution: { ...(storefront.execution as object), byScenario: {} } } as unknown as ReportModel;
    const root = player(replayed, 0, without, onSeeBox);

    element(root, '.view-missing button').click();

    expect(element(root, '.view-missing').textContent).toBe(`${translate('view.noReplay')} ${translate('view.seeBox')}`);
    expect(onSeeBox).toHaveBeenCalledTimes(1);
  });

  it('tells its screen to the guard on the container it is drawn in', () => {
    const root = player(replayed);

    expect(Object.keys((root as HTMLElement & { shownView?: object }).shownView ?? {})).toContain('steps');
  });
});

describe('the cursor of the replay player', () => {
  const cursor = (root: ParentNode) => root.querySelector<SVGElement>('#rpCursor')!;
  // Drawn at its real size: happy-dom lays out nothing, its pane would have no width.
  const atRealSize = (root: HTMLElement) => {
    Object.defineProperty(element(root, '#rpWindow').parentElement!, 'clientWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 2000, configurable: true });
  };
  const clickStep = (root: ParentNode, step: number) => element(root, `.rp-step[data-step="${step}"]`).click();

  it('is not shown under the poster: no gesture has pointed anywhere yet', () => {
    const root = player(replayed);

    expect(cursor(root).hasAttribute('hidden')).toBe(true);
  });

  it('stands on the button a click frame reached by hand is about to click', () => {
    const root = player(replayed);
    atRealSize(root);

    clickStep(root, 3);

    expect(cursor(root).hasAttribute('hidden')).toBe(false);
    expect(cursor(root).style.transform).toBe('translate(640px, 399.4921875px)');
  });

  it('stands on the target of the gesture Next steps on to from a Then, or Previous steps back to', () => {
    const root = player(replayed);
    atRealSize(root);

    clickStep(root, 2);
    element(root, '#rpNext').click();
    const steppedOn = [position(root), cursor(root).style.transform];
    clickStep(root, 4);
    element(root, '#rpPrev').click();

    expect(steppedOn).toEqual([`4 / ${framesOf(replayed)}`, 'translate(640px, 399.4921875px)']);
    expect([cursor(root).hasAttribute('hidden'), cursor(root).style.transform]).toEqual([false, 'translate(640px, 399.4921875px)']);
  });

  it('brings the target of a gesture reached by hand into view, scrolling the replayed page alone', async () => {
    const root = player(replayed);
    atRealSize(root);

    clickStep(root, 3);
    const frame = root.querySelector<HTMLIFrameElement>('#rpFrame iframe')!;
    const belowTheFold = { x: 550, y: 2000, width: 179, height: 47, top: 2000, bottom: 2047, left: 550, right: 729 };
    for (const shown of Array.from(frame.contentDocument!.querySelectorAll('*'))) shown.getBoundingClientRect = () => belowTheFold as DOMRect;
    const scrolled: number[] = [];
    frame.contentWindow!.scrollBy = ((_left: number, top: number) => {
      scrolled.push(top);
    }) as typeof window.scrollBy;
    await Promise.resolve();
    await Promise.resolve();

    expect(scrolled).toHaveLength(1);
    expect(scrolled[0]).toBeGreaterThan(0);
  });

  it('stays where the click left it on the Thens that follow, stepped through by Next', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    try {
      const root = player(accountMenu);
      atRealSize(root);
      clickStep(root, 2);

      element(root, '#rpNext').click();
      await vi.advanceTimersByTimeAsync(5000);
      const afterTheClick = [position(root), cursor(root).hasAttribute('hidden'), cursor(root).style.transform];
      element(root, '#rpNext').click();

      expect(afterTheClick).toEqual(['3 / 4', false, 'translate(1113.546875px, 67.5625px)']);
      expect([position(root), cursor(root).hasAttribute('hidden'), cursor(root).style.transform]).toEqual(['4 / 4', false, 'translate(1113.546875px, 67.5625px)']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not shown on the Then a second Next skips to while the click still plays: nobody knows where it stopped', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    try {
      const root = player(accountMenu);
      atRealSize(root);
      clickStep(root, 2);

      element(root, '#rpNext').click();
      await vi.advanceTimersByTimeAsync(100);
      element(root, '#rpNext').click();

      expect([position(root), cursor(root).hasAttribute('hidden')]).toEqual(['3 / 4', true]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not shown on what a Then verified, reached by its step', () => {
    const root = player(replayed);
    atRealSize(root);
    clickStep(root, 3);

    clickStep(root, 4);

    expect(cursor(root).hasAttribute('hidden')).toBe(true);
  });
});

