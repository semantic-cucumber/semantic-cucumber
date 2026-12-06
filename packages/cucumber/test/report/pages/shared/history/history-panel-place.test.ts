// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { metricOpenedOn, sameAddress, showPanel, syncCompare } from '../../../../../src/report/pages/shared/history/history-panel-place';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the History panel in the address', () => {
  it('opens on the measure the address names, on none for the bare panel', () => {
    expect(metricOpenedOn({ history: 'cases' })).toBe('cases');
    expect(metricOpenedOn({ history: '' })).toBe('');
  });

  it('stays closed for an address of something else, of more than the panel, or of no measure it could name', () => {
    expect(metricOpenedOn({})).toBeNull();
    expect(metricOpenedOn({ scenario: 'x' } as never)).toBeNull();
    expect(metricOpenedOn({ history: 'cases', scenario: 'x' } as never)).toBeNull();
    expect(metricOpenedOn({ history: 'Cases!' })).toBeNull();
  });

  it('tells two addresses the same only when they say the same', () => {
    expect(sameAddress({ history: 'cases' }, { history: 'cases' })).toBe(true);
    expect(sameAddress({ history: 'cases' }, { history: '' })).toBe(false);
  });
});

describe('the History panel on the desk', () => {
  function desk(): { panel: HTMLElement; shown: HTMLElement; hidden: HTMLElement } {
    document.body.innerHTML = '<main><section id="shown"></section><section id="hidden" hidden></section><div id="panel" hidden></div></main>';
    return { panel: document.getElementById('panel')!, shown: document.getElementById('shown')!, hidden: document.getElementById('hidden')! };
  }

  it('takes the place of every other part of the desk when it opens', () => {
    const { panel, shown, hidden } = desk();

    showPanel(panel, true);

    expect([panel.hidden, shown.hidden, hidden.hidden]).toEqual([false, true, true]);
  });

  it('gives each part back as it was when it closes, a part hidden before staying hidden', () => {
    const { panel, shown, hidden } = desk();

    showPanel(panel, true);
    showPanel(panel, false);

    expect([panel.hidden, shown.hidden, hidden.hidden]).toEqual([true, false, true]);
    expect(document.querySelector('[data-before-history]')).toBeNull();
  });

  it('remembers the parts as they were before it first opened, opened twice', () => {
    const { panel, shown } = desk();

    showPanel(panel, true);
    showPanel(panel, true);
    showPanel(panel, false);

    expect(shown.hidden).toBe(false);
  });

  it('offers to compare with any track but the one shown, and shows the compared one', () => {
    document.body.innerHTML =
      '<div id="panel"><select id="hCompare"><option value="">—</option><option value="main">main</option><option value="next">next</option></select></div>';
    const panel = document.getElementById('panel')!;
    const select = panel.querySelector<HTMLSelectElement>('#hCompare')!;

    syncCompare(panel, 'main', 'next');

    expect(Array.from(select.options).map((option) => option.disabled)).toEqual([false, true, false]);
    expect(select.value).toBe('next');
    syncCompare(panel, 'next', null);
    expect(Array.from(select.options).map((option) => option.disabled)).toEqual([false, false, true]);
    expect(select.value).toBe('');
  });
});
