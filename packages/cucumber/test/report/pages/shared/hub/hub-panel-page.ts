import type { Locale } from '../../../../../src/i18n';
import { renderApplicationHome } from '../../../../../src/report/pages/application/home/application-home-page';
import { renderCiGuidePage } from '../../../../../src/report/pages/ci-guide/ci-guide-page';
import type { HubPanel } from '../../../../../src/report/pages/shared/hub/hub-offer';
import { renderProjectHome } from '../../../../../src/report/pages/project/project-home-page';

/**
 * The page a panel of the shared repository is shown on: the guide's when asked, else its owner's home, an
 * application's or a lone project's. The panel is a part of that page's screen, which the components' script takes over.
 */
export function hubPanelPageOf(panel: HubPanel, locale: Locale, now: Date, onGuide = false): string {
  if (onGuide) return renderCiGuidePage({ hub: panel, projects: [], back: '/applications/Shop/' }, locale, now);
  if (panel.owner.kind === 'application') return renderApplicationHome(panel.owner.name, [], [], locale, now, { hub: panel });
  return renderProjectHome({ hasRun: false, project: panel.name, locale, hub: panel });
}
