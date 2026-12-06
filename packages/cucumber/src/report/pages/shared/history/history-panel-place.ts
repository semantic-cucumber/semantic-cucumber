import type { ReportAddress } from '../../../shell/navigation/page-link';

/** The measure the panel opens on, as its address says it (`history`, or `history/cases`); none when the address closes it. */
export function metricOpenedOn(address: ReportAddress): string | null {
  const metric = address.history;
  if (Object.keys(address).length !== 1 || metric === undefined || !/^[a-z]*$/.test(metric)) return null;
  return metric;
}

export function sameAddress(one: ReportAddress, other: ReportAddress): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** The compared track cannot be the one shown; the choice follows the reader's track, as it is when it changes. */
export function syncCompare(panel: HTMLElement, track: string, compare: string | null): void {
  const select = panel.querySelector<HTMLSelectElement>('#hCompare');
  if (select === null) return;
  for (const option of Array.from(select.options)) option.disabled = option.value === track;
  select.value = compare ?? '';
}

/** Open, the panel takes the desk's place, each other part of the desk hidden as it was before, to be given back. */
export function showPanel(panel: HTMLElement, open: boolean): void {
  for (const child of Array.from(panel.parentElement?.children ?? [])) {
    if (child === panel) continue;
    const part = child as HTMLElement;
    if (open) {
      if (part.getAttribute('data-before-history') === null) part.setAttribute('data-before-history', part.hidden ? '1' : '');
      part.hidden = true;
    } else if (part.getAttribute('data-before-history') !== null) {
      part.hidden = part.getAttribute('data-before-history') === '1';
      part.removeAttribute('data-before-history');
    }
  }
  panel.hidden = !open;
  if (open) window.scrollTo(0, 0);
}
