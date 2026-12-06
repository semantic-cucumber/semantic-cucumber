import { describe, expect, it } from 'vitest';
import { COMPONENT_SPELLING, LOCATOR_SPELLING, PAGE_SPELLING, longSpellingOf, writtenAsComponent, writtenAsLocator } from '../../src/vocabulary/page-spelling';

const found = (fragment: string, source: string) => [...source.matchAll(new RegExp(fragment, 'gu'))].map((match) => match[0]);

describe('how a page is written', () => {
  it('finds a page and a layout under UI', () => {
    expect(found(`${PAGE_SPELLING}(?:page|layout)`, 'const A = UI.page({}); const B = UI.layout({});')).toEqual(['UI.page', 'UI.layout']);
  });

  it('finds a component and a locator in their long form and in their short one', () => {
    expect(found(`${COMPONENT_SPELLING}button`, "a: UI.components.button('A'), b: components.button('B')")).toEqual(['UI.components.button', 'components.button']);
    expect(found(`${LOCATOR_SPELLING}css`, "a: UI.by.css('a'), b: by.css('b')")).toEqual(['UI.by.css', 'by.css']);
  });

  it('does not take the member of another object for a page, a component or a locator', () => {
    expect(found(`${PAGE_SPELLING}(?:page|layout)`, 'Then.UI.page(); my.UI.layout(); GUI.page()')).toEqual([]);
    expect(found(`${COMPONENT_SPELLING}button`, 'my.components.button(); subcomponents.button(); Asserts.UI.components.button()')).toEqual([]);
    expect(found(`${LOCATOR_SPELLING}css`, 'standby.css(); close.by.css(); Then.UI.by.css()')).toEqual([]);
  });

  it('tells what a written call is', () => {
    expect(writtenAsLocator("UI.by.css('a')")).toBe(true);
    expect(writtenAsLocator("by.testId('a')")).toBe(true);
    expect(writtenAsLocator("'Check out'")).toBe(false);
    expect(writtenAsComponent("UI.components.button('A')")).toBe(true);
    expect(writtenAsComponent("components.link('A')")).toBe(true);
    expect(writtenAsComponent("UI.by.css('a')")).toBe(false);
  });

  it('gives a call its long form, the one a model keeps and a report shows', () => {
    expect(longSpellingOf("by.css('a')")).toBe("UI.by.css('a')");
    expect(longSpellingOf("components.element(by.testId('total'))")).toBe("UI.components.element(UI.by.testId('total'))");
    expect(longSpellingOf("UI.components.button(UI.by.role('button', 'Close by.css'))")).toBe("UI.components.button(UI.by.role('button', 'Close by.css'))");
  });
});
