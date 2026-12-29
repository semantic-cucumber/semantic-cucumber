// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { startBox } from '../src/scripts/box-on-page';

describe('the Gherkin of the scenario in the Box', () => {
  it('shows or hides on a click of the scenario card, not of a link in it', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} });
    document.body.innerHTML = '<div id="stage"><div id="core"><a href="#">Place an order</a><span>orders</span></div><ul id="gherkin" hidden></ul></div>';
    startBox();
    const click = (selector: string) => document.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    click('#core span');
    expect(document.getElementById('gherkin')!.hidden).toBe(false);
    click('#core a');
    expect(document.getElementById('gherkin')!.hidden).toBe(false);
    click('#core span');
    expect(document.getElementById('gherkin')!.hidden).toBe(true);
  });
});
