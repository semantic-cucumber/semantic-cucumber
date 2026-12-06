import { NO_DOMAIN } from '../../../../../../analysis/sources/feature-domains';
const PLANE = { left: 84, top: 44, width: 560, height: 300, viewWidth: 820, viewHeight: 420, labelGap: 13, nearLabel: 140 };

export interface Ratio {
  readonly covered: number;
  readonly total: number;
}

export interface DomainBreadth {
  readonly domain: string;
  readonly covered: number;
  readonly total: number;
  readonly percent: number;
}

export interface DomainDepth {
  readonly domain: string;
  readonly coveredCases: number;
  readonly totalCases: number;
  readonly percent: number;
}

export interface ProjectCoverage {
  readonly breadth: number;
  readonly depth: number;
  readonly routes: Ratio;
  readonly cases: Ratio;
}

export interface PlanePoint {
  readonly domain: string;
  readonly breadth: number;
  readonly depth: number;
  readonly routes: Ratio;
  readonly cases: Ratio;
}

export interface CoveragePlane {
  readonly points: readonly PlanePoint[];
  readonly project: ProjectCoverage;
  readonly withoutUseCase: readonly string[];
  readonly withoutRoute: readonly string[];
  readonly withNeither: readonly string[];
  readonly routesOutsideDomains: number;
}

export interface PlaneWords {
  readonly breadthAxis: string;
  readonly depthAxis: string;
  readonly breadthEnd: string;
  readonly depthEnd: string;
  readonly deepNarrow: string;
  readonly wideDeep: string;
  readonly nothingYet: string;
  readonly wideShallow: string;
  readonly pointTitle: (name: string, breadth: number, depth: number) => string;
  readonly percent: (value: number) => string;
}

export type PlaneEmphasis = 'breadth' | 'depth';

/** A point per domain measured on both axes; the others are named with what they lack. */
export function coveragePlane(
  breadths: readonly DomainBreadth[],
  depths: readonly DomainDepth[],
  project: ProjectCoverage,
  domains: readonly string[] = [],
  routesOutsideDomains?: number,
): CoveragePlane {
  const depthOf = new Map(depths.filter((depth) => depth.totalCases > 0 && depth.domain !== NO_DOMAIN).map((depth) => [depth.domain, depth]));
  const routed = breadths.filter((breadth) => breadth.total > 0);
  const routedDomains = new Set(routed.map((breadth) => breadth.domain));
  const routesInDomains = breadths.reduce((sum, breadth) => sum + breadth.total, 0);
  return {
    points: routed.flatMap((breadth) => {
      const depth = depthOf.get(breadth.domain);
      if (depth === undefined) return [];
      const routes = { covered: breadth.covered, total: breadth.total };
      const cases = { covered: depth.coveredCases, total: depth.totalCases };
      return [{ domain: breadth.domain, breadth: breadth.percent, depth: depth.percent, routes, cases }];
    }),
    project: { breadth: project.breadth, depth: project.depth, routes: project.routes, cases: project.cases },
    withoutUseCase: routed.filter((breadth) => !depthOf.has(breadth.domain)).map((breadth) => breadth.domain),
    withoutRoute: [...depthOf.keys()].filter((domain) => !routedDomains.has(domain)),
    withNeither: [...new Set(domains)].filter((domain) => domain !== NO_DOMAIN && !routedDomains.has(domain) && !depthOf.has(domain)),
    // A model frozen before the domains counted them: a tag two domains share is then taken off twice.
    routesOutsideDomains: routesOutsideDomains ?? Math.max(0, project.routes.total - routesInDomains),
  };
}

/** The height of each label, pushed below the labels above it that sit close on the horizontal, in the order given. */
export function spreadLabels(anchors: readonly { readonly x: number; readonly y: number }[], gap: number): number[] {
  const placed: { x: number; y: number }[] = [];
  const heights = new Array<number>(anchors.length);
  const byHeight = anchors.map((anchor, index) => ({ ...anchor, index })).sort((above, below) => above.y - below.y);
  for (const anchor of byHeight) {
    const lowestNear = placed.filter((label) => Math.abs(label.x - anchor.x) < PLANE.nearLabel).reduce((lowest, label) => Math.max(lowest, label.y + gap), -Infinity);
    const y = Math.max(anchor.y, lowestNear);
    placed.push({ x: anchor.x, y });
    heights[anchor.index] = y;
  }
  return heights;
}

export function coveragePlaneSvg(plane: Pick<CoveragePlane, 'points' | 'project'>, emphasis: PlaneEmphasis, words: PlaneWords, projectName: string, labelOf: (domain: string) => string): string {
  // Numeric references built at run time: a named entity written here is decoded once the page is parsed, quotes included.
  const escapeText = (text: string) => text.replace(/[&<>"]/gu, (character) => `&#${character.charCodeAt(0)};`);
  const xOf = (breadth: number) => PLANE.left + (PLANE.width * breadth) / 100;
  const yOf = (depth: number) => PLANE.top + PLANE.height - (PLANE.height * depth) / 100;
  const right = PLANE.left + PLANE.width;
  const bottom = PLANE.top + PLANE.height;
  const middleX = PLANE.left + PLANE.width / 2;
  const middleY = PLANE.top + PLANE.height / 2;
  const axisClass = (axis: PlaneEmphasis) => (axis === emphasis ? 'plane-axis plane-axis-on' : 'plane-axis');
  const labelClass = (axis: PlaneEmphasis) => (axis === emphasis ? 'plane-axis-name plane-axis-name-on' : 'plane-axis-name');
  const text = (x: number, y: number, className: string, content: string, anchor = 'start') =>
    `<text x="${x}" y="${y}" class="${className}" text-anchor="${anchor}">${escapeText(content)}</text>`;

  const frame = [
    `<rect class="plane-ground" x="${PLANE.left}" y="${PLANE.top}" width="${PLANE.width}" height="${PLANE.height}"/>`,
    `<line class="plane-middle" x1="${middleX}" y1="${PLANE.top}" x2="${middleX}" y2="${bottom}"/>`,
    `<line class="plane-middle" x1="${PLANE.left}" y1="${middleY}" x2="${right}" y2="${middleY}"/>`,
    `<line class="${axisClass('breadth')}" data-axis="breadth" x1="${PLANE.left}" y1="${bottom}" x2="${right}" y2="${bottom}"/>`,
    `<line class="${axisClass('depth')}" data-axis="depth" x1="${PLANE.left}" y1="${PLANE.top}" x2="${PLANE.left}" y2="${bottom}"/>`,
    text(PLANE.left + 8, PLANE.top + 18, 'plane-quadrant', words.deepNarrow),
    text(right - 8, PLANE.top + 18, 'plane-quadrant', words.wideDeep, 'end'),
    text(PLANE.left + 8, bottom - 10, 'plane-quadrant', words.nothingYet),
    text(right - 8, bottom - 10, 'plane-quadrant', words.wideShallow, 'end'),
    text(PLANE.left - 6, bottom + 4, 'plane-tick', '0%', 'end'),
    text(PLANE.left - 6, PLANE.top + 4, 'plane-tick', '100%', 'end'),
    text(right, bottom + 18, 'plane-tick', '100%', 'middle'),
    text(PLANE.left, PLANE.top - 16, 'plane-end', `↑ ${words.depthEnd}`),
    text(right, bottom + 36, 'plane-end', `${words.breadthEnd} →`, 'end'),
    text(PLANE.left, bottom + 60, labelClass('breadth'), words.breadthAxis),
    `<text x="${PLANE.left - 46}" y="${middleY}" class="${labelClass('depth')}" text-anchor="middle" transform="rotate(-90 ${PLANE.left - 46} ${middleY})">${escapeText(words.depthAxis)}</text>`,
  ];

  const guides = (x: number, y: number, breadth: number, depth: number) => `<g class="plane-guides">`
    + `<line class="plane-guide" x1="${PLANE.left}" y1="${y}" x2="${x}" y2="${y}"/>`
    + `<line class="plane-guide" x1="${x}" y1="${y}" x2="${x}" y2="${bottom}"/>`
    + text(PLANE.left - 6, y + 4, 'plane-guide-value', words.percent(depth), 'end')
    + text(x, bottom + 18, 'plane-guide-value', words.percent(breadth), 'middle')
    + `</g>`;

  const anchors = plane.points.map((point) => ({ x: xOf(point.breadth), y: yOf(point.depth) }));
  const labelHeights = spreadLabels(anchors, PLANE.labelGap);
  const points = plane.points.map((point, index) => {
    const name = labelOf(point.domain);
    const { x, y } = anchors[index] as { x: number; y: number };
    const labelY = labelHeights[index] as number;
    const leader = Math.abs(labelY - y) > 4 ? `<line class="plane-leader" x1="${x + 5}" y1="${y}" x2="${x + 10}" y2="${labelY}"/>` : '';
    return `<g class="plane-mark">${guides(x, y, point.breadth, point.depth)}<circle class="plane-point" data-domain="${escapeText(point.domain)}" tabindex="0" role="button" cx="${x}" cy="${y}" r="4.5"><title>${escapeText(words.pointTitle(name, point.breadth, point.depth))}</title></circle>`
      + leader + text(x + 10, labelY + 3.5, 'plane-label', name) + `</g>`;
  });

  const projectX = xOf(plane.project.breadth);
  const projectY = yOf(plane.project.depth);
  const project = `<g class="plane-mark">${guides(projectX, projectY, plane.project.breadth, plane.project.depth)}<rect class="plane-project" data-project="" tabindex="0" role="button" x="${projectX - 5.5}" y="${projectY - 5.5}" width="11" height="11" transform="rotate(45 ${projectX} ${projectY})"/>`
    + text(projectX, projectY + 22, 'plane-project-label', `${projectName} · ${words.percent(plane.project.breadth)} × ${words.percent(plane.project.depth)}`, 'middle') + `</g>`;

  return `<svg class="plane" viewBox="0 0 ${PLANE.viewWidth} ${PLANE.viewHeight}" role="img">${frame.join('')}${points.join('')}${project}</svg>`;
}

