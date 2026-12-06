import { LAYOUT_ROUTE } from './declarations/page-declarations';

interface MeasuredPage {
  readonly route: string;
  readonly touched: number;
  readonly total: number;
  readonly percent: number;
}

/**
 * Below this many actions, a percentage says nothing: two actions make 0, 50 or 100 %. A constant,
 * not the corpus median, so that a page never changes tier from one run to the next by itself.
 */
const MEASURED_PAGE_ACTIONS = 5;

/** The declared pages among those to strengthen: the layout is no page, and its actions are told apart. */
export function weakPagesOf(toStrengthen: readonly string[]): readonly string[] {
  return toStrengthen.filter((route) => route !== LAYOUT_ROUTE);
}

/**
 * The pages to strengthen, in two tiers: pages with enough actions for a percentage to mean
 * something, weakest coverage first, then the small ones by what they leave untouched. A page fully
 * covered is none of them.
 */
export function rankToStrengthen(pages: readonly MeasuredPage[]): string[] {
  const untouched = (page: MeasuredPage): number => page.total - page.touched;
  const open = pages.filter((page) => untouched(page) > 0);
  const measured = open
    .filter((page) => page.total >= MEASURED_PAGE_ACTIONS)
    .sort((a, b) => a.touched / a.total - b.touched / b.total || untouched(b) - untouched(a) || a.route.localeCompare(b.route));
  const small = open
    .filter((page) => page.total < MEASURED_PAGE_ACTIONS)
    .sort((a, b) => untouched(b) - untouched(a) || a.route.localeCompare(b.route));
  return [...measured, ...small].map((page) => page.route);
}
