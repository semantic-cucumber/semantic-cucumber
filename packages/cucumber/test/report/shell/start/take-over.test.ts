// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { h } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { afterEach, describe, expect, it } from 'vitest';
import { renderScreen, renderScreenOrNothing } from '../../../../src/report/shell/start/render-screen';
import { pageContextOf, usePageContext } from '../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../src/report/shell/start/take-over';
import { Text } from '../../../../src/report/ui/components/Text';

interface CounterView {
  readonly start: number;
}

/** A screen that keeps a state of its own, as an unfolded panel does: what the browser takes over must keep working. */
function Counter({ view }: { readonly view: CounterView }) {
  const [count, setCount] = useState(view.start);
  return h('button', { type: 'button', onClick: () => setCount(count + 1) }, h(Text, { said: { key: 'common.scenarios', params: { count } } }));
}

/** A screen that learns a fact only the browser knows once it arrives, as the rail reads what the reader arranged. */
const seen: string[] = [];

function Arriving() {
  const [arrived, setArrived] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [echoed, setEchoed] = useState(0);
  useLayoutEffect(() => {
    seen.push('arrival');
    setArrived(true);
  }, []);
  useLayoutEffect(() => {
    seen.push(`click ${clicks}`);
    setEchoed(clicks);
  }, [clicks]);
  return h('button', { type: 'button', onClick: () => setClicks(clicks + 1) }, `${arrived ? 'here' : 'away'} ${echoed}`);
}

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);

function pageWith(html: string): void {
  document.body.innerHTML = [
    `<section id="p-counter" data-screen="counter" data-screen-locale="en">${html}</section>`,
    `<script type="application/json" id="counterView">${JSON.stringify({ start: 2 })}</script>`,
    '<section id="p-other" data-screen="other" data-screen-locale="en"><b>kept</b></section>',
    '<section id="p-template"><i>drawn by the template</i></section>',
  ].join('');
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a screen rendered in Node', () => {
  it('is the HTML of its components, said in the reader language', () => {
    expect(renderScreen(Counter, { start: 2 }, context)).toBe('<button type="button"><span>2 scenarios</span></button>');
  });
});

function Broken(): never {
  throw new Error('a wording without its parameter');
}

describe('a screen that cannot be rendered', () => {
  it('leaves its container empty in Node, as the template script failing left it, and the report stands', () => {
    expect(renderScreenOrNothing(Broken, {}, context)).toBe('');
  });

  it('is left to the template by the browser, and the other screens are taken over all the same', () => {
    const errors: unknown[] = [];
    const reported = console.error;
    console.error = (...said: unknown[]) => errors.push(said);
    document.body.innerHTML = [
      '<section data-screen="broken"></section><script type="application/json" id="brokenView">{}</script>',
      `<section id="p-counter" data-screen="counter">${renderScreen(Counter, { start: 2 }, context)}</section>`,
      `<script type="application/json" id="counterView">${JSON.stringify({ start: 2 })}</script>`,
    ].join('');

    const taken = takeOverScreens({ broken: Broken, counter: Counter }, document, context);
    console.error = reported;

    expect(taken).toEqual(['counter']);
    expect(errors).toHaveLength(1);
  });
});

/** A screen whose words are in an attribute too: the browser's take-over corrects a text, not an attribute. */
function Titled() {
  const context = usePageContext();
  return h('span', { title: context.translate({ key: 'common.scenarios', params: { count: 2 } }) }, context.translate({ key: 'common.scenarios', params: { count: 2 } }));
}

describe('a screen the reader reads in another language than the one Node wrote it in', () => {
  it('is drawn again in the reader language, attributes included', () => {
    document.body.innerHTML = `<section data-screen="titled" data-screen-locale="en">${renderScreen(Titled, {}, context)}</section><script type="application/json" id="titledView">{}</script>`;
    const french = pageContextOf('fr', createTranslator(CATALOGS.fr, 'fr') as never);

    takeOverScreens({ titled: Titled }, document, french);

    expect(document.querySelector('[data-screen="titled"]')!.innerHTML).toBe('<span title="2 scénarios">2 scénarios</span>');
  });
});

describe('a screen only the browser can draw', () => {
  it('is drawn in its empty container, from the view the page embeds', () => {
    document.body.innerHTML = '<section data-screen="counter"></section><script type="application/json" id="counterView">{"start":4}</script>';

    expect(takeOverScreens({ counter: Counter }, document, context)).toEqual(['counter']);

    expect(document.querySelector('[data-screen="counter"]')!.textContent).toBe('4 scenarios');
  });
});

describe('a screen fed by the model the page holds', () => {
  it('is given that model, the page embedding no view of its own for it', () => {
    document.body.innerHTML = `<section data-screen="counter" data-screen-model data-screen-locale="en">${renderScreen(Counter, { start: 5 }, context)}</section>`;

    expect(takeOverScreens({ counter: Counter }, document, context, { start: 5 })).toEqual(['counter']);
    document.querySelector<HTMLButtonElement>('[data-screen="counter"] button')!.click();

    expect(document.querySelector('[data-screen="counter"]')!.textContent).toBe('6 scenarios');
  });

  it('is left to the template when the page lends no model', () => {
    document.body.innerHTML = '<section data-screen="counter" data-screen-model></section>';

    expect(takeOverScreens({ counter: Counter }, document, context)).toEqual([]);
  });

  it('reads its own view, not the model, when its container does not ask for the model', () => {
    document.body.innerHTML = '<section data-screen="counter"></section><script type="application/json" id="counterView">{"start":4}</script>';

    takeOverScreens({ counter: Counter }, document, context, { start: 9 });

    expect(document.querySelector('[data-screen="counter"]')!.textContent).toBe('4 scenarios');
  });
});

describe('a screen taken over by the browser', () => {
  it('keeps the HTML written in Node as it is', () => {
    const html = renderScreen(Counter, { start: 2 }, context);
    pageWith(html);

    expect(takeOverScreens({ counter: Counter }, document, context)).toEqual(['counter']);

    expect(document.getElementById('p-counter')!.innerHTML).toBe(html);
  });

  it('answers the reader at once, as the template draws in the click itself', () => {
    pageWith(renderScreen(Counter, { start: 2 }, context));
    takeOverScreens({ counter: Counter }, document, context);

    document.querySelector<HTMLButtonElement>('#p-counter button')!.click();

    expect(document.getElementById('p-counter')!.textContent).toBe('3 scenarios');
  });

  it('leaves alone a screen it does not know, and what the template draws', () => {
    pageWith(renderScreen(Counter, { start: 2 }, context));

    expect(takeOverScreens({ counter: Counter }, document, context)).toEqual(['counter']);

    expect(document.getElementById('p-other')!.innerHTML).toBe('<b>kept</b>');
    expect(document.getElementById('p-template')!.innerHTML).toBe('<i>drawn by the template</i>');
  });

  it('takes over nothing when the page embeds no view for the screen', () => {
    document.body.innerHTML = `<section id="p-counter" data-screen="counter">${renderScreen(Counter, { start: 2 }, context)}</section>`;

    expect(takeOverScreens({ counter: Counter }, document, context)).toEqual([]);
  });

  it("does what a screen does on arriving once, though it sets the screen's state, as taken over or drawn again", async () => {
    for (const locale of ['en', 'fr']) {
      seen.length = 0;
      document.body.innerHTML = `<section data-screen="arriving" data-screen-locale="${locale}"><button type="button">away 0</button></section><script type="application/json" id="arrivingView">{}</script>`;
      takeOverScreens({ arriving: Arriving as never }, document, context);
      await Promise.resolve();

      expect(seen).toEqual(['arrival', 'click 0']);
      expect(document.querySelector('[data-screen="arriving"]')!.textContent).toBe('here 0');
    }
  });

  it("does what a click sets off once, though it sets the screen's state again", async () => {
    seen.length = 0;
    document.body.innerHTML = '<section data-screen="arriving"></section><script type="application/json" id="arrivingView">{}</script>';
    takeOverScreens({ arriving: Arriving as never }, document, context);
    await Promise.resolve();

    document.querySelector<HTMLButtonElement>('[data-screen="arriving"] button')!.click();
    await Promise.resolve();

    expect(seen).toEqual(['arrival', 'click 0', 'click 1']);
    expect(document.querySelector('[data-screen="arriving"]')!.textContent).toBe('here 1');
  });
});
