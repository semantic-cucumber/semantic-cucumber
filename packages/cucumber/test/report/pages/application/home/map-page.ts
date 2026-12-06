import type { Locale } from '../../../../../src/i18n';
import { renderApplicationHome } from '../../../../../src/report/pages/application/home/application-home-page';
import type { ApplicationMapView } from '../../../../../src/report/pages/application/map/application-map';
import { withServedScriptsInlined } from '../../../shell/served/served-scripts-inlined';

const NOW = new Date('2026-10-30T12:00:00Z');

/**
 * The page a map is shown in, an application's home holding it alone, with the scripts it loads apart written in: the
 * map is a part of the desk, which the components' script takes over. A style asked for comes first, as a page
 * that sets it before the map's own.
 */
export function mapPageOf(view: ApplicationMapView, { locale = 'fr', style = '' }: { readonly locale?: Locale; readonly style?: string } = {}): string {
  const page = renderApplicationHome('Marketplace', [], [], locale, NOW, { map: view });
  return withServedScriptsInlined(style === '' ? page : page.replace('<head>', `<head><style>${style}</style>`));
}
