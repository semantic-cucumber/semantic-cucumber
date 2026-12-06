import { describe, expect, it } from 'vitest';
import { RAIL_DISPLAY_KEY, rememberedDisplay, railDisplayAtLoad, toggledDisplay } from '../../../../../src/report/pages/shared/rail/rail-display';

describe('the rail, shown or hidden', () => {
  it('turns from one to the other at its menu button', () => {
    expect(toggledDisplay('shown')).toBe('hidden');
    expect(toggledDisplay('hidden')).toBe('shown');
  });

  it('starts hidden on a report, to leave it the width, and shown on a home, while the reader chose nothing', () => {
    expect(railDisplayAtLoad(null, 'report')).toEqual({ display: 'hidden', forget: false });
    expect(railDisplayAtLoad(null, 'home')).toEqual({ display: 'shown', forget: false });
  });

  it('keeps the reader choice on a page of the same kind: a report reloaded, another report', () => {
    expect(railDisplayAtLoad(rememberedDisplay('report', 'shown'), 'report')).toEqual({ display: 'shown', forget: false });
    expect(railDisplayAtLoad(rememberedDisplay('home', 'hidden'), 'home')).toEqual({ display: 'hidden', forget: false });
  });

  it('forgets the reader choice on a page of the other kind', () => {
    expect(railDisplayAtLoad(rememberedDisplay('report', 'shown'), 'home')).toEqual({ display: 'shown', forget: true });
    expect(railDisplayAtLoad(rememberedDisplay('home', 'hidden'), 'report')).toEqual({ display: 'hidden', forget: true });
  });

  it('starts as the page would have it from a choice it cannot read', () => {
    expect(railDisplayAtLoad('hidden', 'home')).toEqual({ display: 'shown', forget: true });
    expect(railDisplayAtLoad('{', 'report')).toEqual({ display: 'hidden', forget: true });
  });

  it('keeps the reader choice under a key of its own', () => {
    expect(RAIL_DISPLAY_KEY).toBe('semantic-cucumber.rail');
  });
});
