import { describe, expect, it } from 'vitest';
import { REPORT_WITH_RAIL_STYLE } from '../../../../../src/report/pages/run-report/document/report-page-parts';

const flat = REPORT_WITH_RAIL_STYLE.replace(/\s+/g, ' ');

function declarationsOf(selector: string): string[] {
  const rules = [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  return rules.filter((rule) => rule[1]!.trim() === selector).map((rule) => rule[2]!.trim());
}

describe('a report beside the rail', () => {
  it('puts its bar above its banners, the rail shown or hidden: the bar belongs to the frame, a banner to the report', () => {
    expect(declarationsOf('body.with-rail > .topbar').join(' ')).toContain('order: -1;');
    expect(declarationsOf('body.with-rail').join(' ')).toMatch(/display: flex; flex-direction: column;/);
  });

  it('only gives the width back to the report when the rail is hidden, its bar starting after the head of the rail', () => {
    expect(declarationsOf('body.with-rail:has(> .rail[data-rail="hidden"])').join(' ')).toContain('padding-left: 0;');
    expect(declarationsOf('body.with-rail:has(> .rail[data-rail="hidden"]) > .topbar').join(' ')).toMatch(/^padding-left: [^;]+;$/);
  });
});
