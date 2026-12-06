// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { followTopbarHeight } from '../../../../../src/report/pages/run-report/frame/topbar-height';

describe("the height of the report's bar", () => {
  it('is kept for the bars that stick under it, again whenever the window is resized', () => {
    document.body.innerHTML = '<header class="topbar"></header>';
    const topbar = document.querySelector<HTMLElement>('header.topbar')!;
    let height = 64;
    Object.defineProperty(topbar, 'offsetHeight', { get: () => height });

    followTopbarHeight(document, window);
    const atLoad = document.documentElement.style.getPropertyValue('--topbar-height');
    height = 112;
    window.dispatchEvent(new Event('resize'));

    expect([atLoad, document.documentElement.style.getPropertyValue('--topbar-height')]).toEqual(['64px', '112px']);
  });

  it('is left alone on a page without the bar', () => {
    document.body.innerHTML = '';
    document.documentElement.style.removeProperty('--topbar-height');

    followTopbarHeight(document, window);

    expect(document.documentElement.style.getPropertyValue('--topbar-height')).toBe('');
  });
});
