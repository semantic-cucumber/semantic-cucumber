import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import { RAIL_HEAD_HEIGHT } from '../rail/rail-style';
import { escapeHtml } from '../../../../support/html-escape';

/** What a page shows, its project or its application, leading to its own page when it has one. */
export interface FrameTitle {
  readonly name: string;
  /** None when the page cannot lead there: a project the registry does not know yet. */
  readonly href?: string;
}

const INK = '#283b2b';
const PAPER = '#faf7ef';
const MUTED = `color-mix(in srgb, ${PAPER} 62%, ${INK})`;
// A shade below the paper: the tab shown, in the paper's own colour, stays what the bar shows first.
const TITLE = `color-mix(in srgb, ${PAPER} 82%, ${INK})`;
// The side margin of a home's desk: the frame's title and a report's bar line up on it.
const PAGE_MARGIN = 'clamp(1rem, 4vw, 3.5rem)';

/** The name of what the page shows, in the serif of the titles: the rail already says which application holds it. */
export function frameTitle(title: FrameTitle): string {
  return title.href === undefined
    ? `<span class="frame-title">${escapeHtml(title.name)}</span>`
    : `<a class="frame-title" href="${escapeHtml(title.href)}">${escapeHtml(title.name)}</a>`;
}

/** The dark bar across the top of a home, beside the rail: the two make one frame around the page. */
export function frameBar(title?: FrameTitle): string {
  return `<header class="frame-bar">${title === undefined ? '' : frameTitle(title)}</header>`;
}

/** Its colours are its own, as the rail's are: a home and a report draw the same frame. */
export const FRAME_STYLE = `
  /* The room of the scrollbar kept: a view long enough to scroll would move the centred column by half its width. */
  html { scrollbar-gutter: stable; }
  .frame-main { min-width: 0; }
  .frame-bar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; height: ${RAIL_HEAD_HEIGHT}; padding: 0 ${PAGE_MARGIN}; background: ${INK}; }
  .frame-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 1.2rem/1.2 Georgia, "Times New Roman", serif; color: ${TITLE}; text-decoration: none; }
  a.frame-title:hover { color: ${PAPER}; }
`;

/** The report's own bar, dark beside the rail: its title apart from its tabs, the tab shown in the paper's colour. */
export const REPORT_FRAME_STYLE = `
  body.with-rail .topbar { background: ${INK}; border-bottom: 0; }
  /* The bar takes the margins of the homes' bar, its title set on the left: the project's name stays put from its home to its report. The body is centred, as the homes' is. */
  body.with-rail .rpt-header { margin: 0; padding-left: ${PAGE_MARGIN}; padding-right: ${PAGE_MARGIN}; }
  /* Its full width, up to its maximum: in the flex of the page, it would take its view's width and, centred, move with each view. */
  body.with-rail main.container { width: 100%; box-sizing: border-box; margin: 0 auto; padding-left: ${PAGE_MARGIN}; padding-right: ${PAGE_MARGIN}; }
  body.with-rail .rpt-header .frame-title { align-self: center; max-width: 22rem; margin-right: 2.4rem; }
  body.with-rail .tab { color: ${MUTED}; }
  body.with-rail .tab:hover { color: ${PAPER}; }
  body.with-rail .tab.active { color: ${PAPER}; border-bottom-color: ${PAPER}; }
`;

/** The title of a project's page in the frame: its name, leading to its home once the registry knows it. */
export function projectTitle(current: ProjectChoice | undefined, name: string): FrameTitle {
  return current === undefined || current.id === '' ? { name } : { name, href: `/projects/${encodeURIComponent(current.id)}/home` };
}
