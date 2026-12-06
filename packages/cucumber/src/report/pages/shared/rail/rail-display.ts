/** The rail, shown beside the page, or hidden but for its head: the library's mark and name, and its menu button. */
export type RailDisplay = 'shown' | 'hidden';

/** The kind of page the rail stands beside: a report wants the width, a home wants the projects. */
export type RailPage = 'report' | 'home';

/** Where the reader's last choice is kept, for the tab alone, with the kind of page it was made on. */
export const RAIL_DISPLAY_KEY = 'semantic-cucumber.rail';

export function toggledDisplay(display: RailDisplay): RailDisplay {
  return display === 'shown' ? 'hidden' : 'shown';
}

export function displayByDefault(page: RailPage): RailDisplay {
  return page === 'report' ? 'hidden' : 'shown';
}

export function rememberedDisplay(page: RailPage, display: RailDisplay): string {
  return JSON.stringify({ page, display });
}

/** How the rail starts: as the reader left it on a page of the same kind, else as the page would have it, the old choice forgotten. */
export function railDisplayAtLoad(stored: string | null, page: RailPage): { readonly display: RailDisplay; readonly forget: boolean } {
  if (stored === null) return { display: displayByDefault(page), forget: false };
  const choice = choiceOf(stored);
  if (choice !== undefined && choice.page === page) return { display: choice.display, forget: false };
  return { display: displayByDefault(page), forget: true };
}

function choiceOf(stored: string): { readonly page: RailPage; readonly display: RailDisplay } | undefined {
  try {
    const choice = JSON.parse(stored) as { page?: unknown; display?: unknown };
    const page = choice.page === 'report' || choice.page === 'home' ? choice.page : undefined;
    const display = choice.display === 'shown' || choice.display === 'hidden' ? choice.display : undefined;
    return page !== undefined && display !== undefined ? { page, display } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Run as the page reads it, right after the rail, before the page is drawn: the reader's choice for this kind of page
 * applied at once, rather than when the page's scripts arrive, seconds later on a large report.
 */
export const RAIL_RESTORE_SCRIPT =
  `(function(){try{var rail=document.querySelector('aside.rail[data-rail-page]');` +
  `var choice=JSON.parse(sessionStorage.getItem('${RAIL_DISPLAY_KEY}')||'null');` +
  `if(rail&&choice&&choice.page===rail.dataset.railPage&&(choice.display==='shown'||choice.display==='hidden'))rail.dataset.rail=choice.display;}catch(e){}})();`;
