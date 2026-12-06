import { describe, expect, it } from 'vitest';
import { coveragePlane, coveragePlaneSvg, spreadLabels, type PlaneWords } from '../../../../../../../src/report/pages/run-report/back/home/explanations/coverage-plane';

const breadths = [
  { domain: 'stockAlerts', covered: 0, total: 5, percent: 0 },
  { domain: 'order', covered: 7, total: 10, percent: 70 },
  { domain: 'orderHistory', covered: 3, total: 3, percent: 100 },
];
const depths = [
  { domain: 'order', coveredCases: 9, totalCases: 21, percent: 43 },
  { domain: 'orderHistory', coveredCases: 4, totalCases: 14, percent: 29 },
  { domain: 'productNotifications', coveredCases: 2, totalCases: 2, percent: 100 },
  { domain: '—', coveredCases: 2, totalCases: 4, percent: 50 },
];
const project = { breadth: 42, depth: 41, routes: { covered: 45, total: 106 }, cases: { covered: 80, total: 196 } };

const words: PlaneWords = {
  breadthAxis: 'Breadth · attached routes',
  depthAxis: 'Depth · cases',
  breadthEnd: 'Every route tested at least once',
  depthEnd: 'Every use case tested in depth',
  deepNarrow: 'Deep but narrow',
  wideDeep: 'Wide and deep',
  nothingYet: 'Everything left to do',
  wideShallow: 'Wide but shallow',
  pointTitle: (name, breadth, depth) => `${name}: ${breadth}% of the routes, ${depth}% of the cases`,
  percent: (value) => `${value}%`,
};

describe('the plane of breadth by depth', () => {
  it('places a domain that has both routes and cases, at its two percents, with the fractions behind them', () => {
    const plane = coveragePlane(breadths, depths, project);

    expect(plane.points).toEqual([
      { domain: 'order', breadth: 70, depth: 43, routes: { covered: 7, total: 10 }, cases: { covered: 9, total: 21 } },
      { domain: 'orderHistory', breadth: 100, depth: 29, routes: { covered: 3, total: 3 }, cases: { covered: 4, total: 14 } },
    ]);
    expect(plane.project).toEqual({ breadth: 42, depth: 41, routes: { covered: 45, total: 106 }, cases: { covered: 80, total: 196 } });
  });

  it('leaves out a domain with routes but no use case, and one with use cases but no route, each told apart', () => {
    const plane = coveragePlane(breadths, depths, project);

    expect(plane.withoutUseCase).toEqual(['stockAlerts']);
    expect(plane.withoutRoute).toEqual(['productNotifications']);
  });

  it('names apart a domain of the features with neither routes nor use case (d16)', () => {
    const plane = coveragePlane(breadths, depths, project, ['order', 'orderHistory', 'stockAlerts', 'productNotifications', 'reviews']);

    expect(plane.withNeither).toEqual(['reviews']);
  });

  it('counts the routes of the API no domain claims, for a model frozen before the domains counted them', () => {
    expect(coveragePlane(breadths, depths, project).routesOutsideDomains).toBe(106 - 18);
    expect(coveragePlane(breadths, depths, { ...project, routes: { covered: 10, total: 18 } }).routesOutsideDomains).toBe(0);
  });

  it('takes the routes no domain claims as the domains counted them, each once', () => {
    expect(coveragePlane(breadths, depths, project, [], 91).routesOutsideDomains).toBe(91);
  });

  it('has no point without domains, and keeps the project', () => {
    const plane = coveragePlane([], [], project);

    expect(plane.points).toEqual([]);
    expect(plane.project).toEqual({ breadth: 42, depth: 41, routes: { covered: 45, total: 106 }, cases: { covered: 80, total: 196 } });
  });
});

describe('the labels of the plane', () => {
  it('pushes apart the labels of close points, in their vertical order', () => {
    expect(spreadLabels([{ x: 400, y: 120 }, { x: 400, y: 110 }, { x: 400, y: 115 }], 15)).toEqual([140, 110, 125]);
  });

  it('leaves a label alone when the points are far apart on the horizontal', () => {
    expect(spreadLabels([{ x: 100, y: 110 }, { x: 400, y: 112 }], 15)).toEqual([110, 112]);
  });
});

describe('the drawing of the plane', () => {
  const plane = coveragePlane(breadths, depths, project);
  const svg = (emphasis: 'breadth' | 'depth') => coveragePlaneSvg(plane, emphasis, words, 'orders', (domain) => domain.toUpperCase());

  it('draws a point per domain, named, and the project as a diamond with its two percents', () => {
    const drawing = svg('depth');

    expect(drawing.match(/class="plane-point"/gu)).toHaveLength(2);
    expect(drawing).toContain('<title>ORDER: 70% of the routes, 43% of the cases</title>');
    expect(drawing).toContain('>ORDER<');
    expect(drawing).toContain('class="plane-project"');
    expect(drawing).toContain('orders · 42% × 41%');
  });

  it('makes each point and the project a control, by mouse and keyboard, that names what it opens', () => {
    const drawing = svg('depth');

    expect(drawing).toMatch(/<circle class="plane-point" data-domain="order" tabindex="0" role="button"/u);
    expect(drawing).toMatch(/<rect class="plane-project" data-project="" tabindex="0" role="button"/u);
  });

  it('draws for each point and the project its rules to both axes, with their values, kept hidden until shown', () => {
    const drawing = svg('depth');
    const markOf = (needle: string) => drawing.split('<g class="plane-mark"').find((mark) => mark.includes(needle)) ?? '';

    expect(drawing.match(/<g class="plane-mark"/gu)).toHaveLength(3);
    expect(drawing.match(/<g class="plane-guides"/gu)).toHaveLength(3);
    expect(markOf('data-domain="orderHistory"').match(/class="plane-guide"/gu)).toHaveLength(2);
    expect(markOf('data-domain="orderHistory"')).toMatch(/class="plane-guide-value"[^>]*>29%</u);
    expect(markOf('data-domain="orderHistory"')).toMatch(/class="plane-guide-value"[^>]*>100%</u);
    expect(markOf('data-project')).toMatch(/class="plane-guide-value"[^>]*>41%</u);
    expect(markOf('data-project')).toMatch(/class="plane-guide-value"[^>]*>42%</u);
  });

  it('writes what each end of the axes means, and names the four quadrants', () => {
    const drawing = svg('depth');

    for (const text of [words.breadthEnd, words.depthEnd, words.deepNarrow, words.wideDeep, words.nothingYet, words.wideShallow]) expect(drawing).toContain(text);
  });

  it('brings forward the axis of the stat clicked', () => {
    expect(svg('depth')).toMatch(/class="plane-axis plane-axis-on"[^>]*data-axis="depth"/u);
    expect(svg('breadth')).toMatch(/class="plane-axis plane-axis-on"[^>]*data-axis="breadth"/u);
    expect(svg('breadth')).not.toMatch(/plane-axis-on"[^>]*data-axis="depth"/u);
  });

  it('escapes the names it writes', () => {
    const odd = coveragePlane([{ domain: 'a<b', covered: 1, total: 1, percent: 100 }], [{ domain: 'a<b', coveredCases: 1, totalCases: 1, percent: 100 }], project);

    expect(coveragePlaneSvg(odd, 'depth', words, 'p&q', (domain) => domain)).not.toMatch(/a<b|p&q/u);
  });
});
