import { describe, expect, it } from 'vitest';
import { RAIL_STYLE } from '../../../../../src/report/pages/shared/rail/rail-style';

const flat = RAIL_STYLE.replace(/\s+/g, ' ');

function ruleOf(selector: string): string {
  const at = flat.indexOf(`${selector} {`);
  if (at < 0) return '';
  return flat.slice(at, flat.indexOf('}', at) + 1);
}

describe('the rail moving between two pages', () => {
  it('asks the browser to carry a transition from one page of the server to the next', () => {
    expect(flat).toContain('@view-transition { navigation: auto; }');
  });

  it('names the rail shown alone, so that a rail that goes or comes slides by the left edge', () => {
    expect(ruleOf('.rail[data-rail="shown"]')).toContain('view-transition-name: rail;');
    expect(ruleOf('.rail[data-rail="hidden"]')).toContain('view-transition-name: none;');
    expect(ruleOf('::view-transition-old(rail):only-child')).toMatch(/animation: rail-out /);
    expect(ruleOf('::view-transition-new(rail):only-child')).toMatch(/animation: rail-in /);
    expect(flat).toMatch(/@keyframes rail-out \{ to \{ transform: translateX\(-100%\)/);
    expect(flat).toMatch(/@keyframes rail-in \{ from \{ transform: translateX\(-100%\)/);
  });

  it('keeps the head of the rail in place: its brand and its menu button are named apart from it', () => {
    expect(ruleOf('.rail-brand')).toContain('view-transition-name: rail-brand;');
    expect(ruleOf('.rail-menu')).toContain('view-transition-name: rail-menu;');
  });

  it('moves nothing for a reader who asked for less motion', () => {
    expect(flat).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ ::view-transition-old\(rail\), ::view-transition-new\(rail\) \{ animation: none/);
  });
});
