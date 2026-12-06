import { readPages, type PageDeclaration } from './pages';
import type { SourceLocation, SystemFamily } from './families';

/**
 * A page is declared without an `extends Systems.*` class (`const Layout = UI.layout({ elements: … })`), so
 * `readSystemFamilies` misses it. Without reading the page declaration, a proof on `Layout.toasts` falls back to
 * an external API and its toast is neither iconified nor counted as a use case output.
 *
 * The effect links by the name the sentence writes (`Layout.toasts`); `system` is the runtime observable name
 * (`dom:layout::toasts`), which joins the tile to its payload as `db:shipping` does for a database.
 */

const KIND_ICON: Readonly<Record<string, string>> = {
  TOASTER: '🔔',
  SECTION: '▤',
  ELEMENT: '▢',
  DIALOG: '▭',
  LIST: '☰',
  TABLE: '▦',
  ALERT: '⚠',
  TOOLTIP: '💬',
  DROPDOWN: '▾',
  TABS: '⇆',
  MENU: '≡',
  DISCLOSURE: '⌄',
  BUTTON: '👆',
  LINK: '🔗',
  TEXTBOX: '✎',
  CHECKBOX: '☑',
  RADIOGROUP: '◉',
};

function prefixOf(kind: 'layout' | 'page', route: string | undefined): string {
  return kind === 'layout' ? 'layout' : route ?? '';
}

/** `variable` (`VAR.key`) is what the sentence writes; `system` (`dom:prefix::key`) is the runtime observable name. */
export function readPageFamilies(source: string, location?: SourceLocation): SystemFamily[] {
  return readPages(source, location).flatMap(familiesOfPage);
}

export function familiesOfPage(page: PageDeclaration): SystemFamily[] {
  const prefix = prefixOf(page.kind, page.route);
  return page.regions.flatMap((region) => {
    const family = {
      variable: `${page.variable}.${region.key}`,
      system: `dom:${prefix}::${region.key}`,
      family: 'ui' as const,
      label: region.key,
      icon: KIND_ICON[region.kind] ?? '🖥️',
      outbound: false,
    };
    // A toaster read as what is shown now (`Layout.toasts.visible`, formerly `.shown`) is the same element, read otherwise.
    return region.kind === 'TOASTER'
      ? [family, { ...family, variable: `${family.variable}.shown` }, { ...family, variable: `${family.variable}.visible` }]
      : [family];
  });
}
