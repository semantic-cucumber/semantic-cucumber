import type { HomeActions } from '../home-actions';

/** Where each way forward leads: a section of the home, brought into view and flashed, or another screen of the page. */
export function goToTrack(kind: string, page: Partial<HomeActions>): void {
  const sections: Readonly<Record<string, string>> = {
    broken: 'homeWaysSec',
    unplayed: 'homeWaysSec',
    migrationBroken: 'homeMigrationSec',
    migrationReady: 'homeMigrationSec',
    divergent: 'homeMatrixSec',
    cases: 'homeBetterSec',
    shallow: 'homeBetterSec',
  };
  if (kind === 'holes') return page.openHoles?.();
  if (kind === 'incomplete') return page.openIncomplete?.();
  if (kind === 'routes') return page.domainCoverage ? bringIntoView('homeUncoveredSec') : undefined;
  if (sections[kind]) bringIntoView(sections[kind]);
}

// Below the sticky bar of the page, about 81 pixels high: aimed lower, the section would slide under it.
export function bringIntoView(id: string): void {
  const section = document.getElementById(id);
  if (!section) return;
  window.scrollTo({ top: Math.max(0, section.getBoundingClientRect().top + window.scrollY - 96), behavior: 'smooth' });
  section.classList.remove('flash');
  void section.offsetWidth;
  section.classList.add('flash');
}
