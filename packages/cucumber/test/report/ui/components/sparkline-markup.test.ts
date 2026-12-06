import { describe, expect, it } from 'vitest';
import { sparkline } from '../../../../src/report/ui/components/sparkline-markup';

describe('a small curve', () => {
  it('draws one point per value, the highest at the top', () => {
    const svg = sparkline([0, 50, 100], 100, 20);

    expect(svg).toContain('d="M0,18 L50,10 L100,2"');
    expect(svg).toContain('<circle cx="100" cy="2"');
  });

  it('sits in the middle when nothing moved', () => {
    expect(sparkline([40, 40], 100, 20)).toContain('d="M0,10 L100,10"');
  });

  it('draws a vertical line where the population it sums changed, saying why', () => {
    const svg = sparkline([0, 50, 100], 100, 20, [{ index: 1, label: 'front joins the curve' }]);

    expect(svg).toContain('<line class="spark-join" x1="50" y1="0" x2="50" y2="20"/>');
  });

  it('lets the hand find the line of a join, wider than it is drawn, and tells why on hover', () => {
    const svg = sparkline([0, 50, 100], 100, 20, [{ index: 1, label: 'front joins the curve' }]);

    expect(svg).toContain('<line class="spark-join-hit" x1="50" y1="0" x2="50" y2="20"><title>front joins the curve</title></line>');
  });

  it('is not drawn from a single point', () => {
    expect(sparkline([40])).toBe('');
  });
});
