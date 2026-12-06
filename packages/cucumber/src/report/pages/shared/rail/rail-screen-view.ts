import type { Locale } from '../../../../i18n/locale';
import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import type { ArrangeView } from './arrange/arrange-gestures';
import { arrangeViewOf } from './arrange/arrange-view';
import { railViewOf, type RailOptions, type RailView } from './rail-view';
import { settingsViewOf, type SettingsView } from './settings/settings-view';
import { catalogText, type CatalogText } from '../../../../support/view-text';
import type { RailPage } from './rail-display';

/** The rail whole: its projects, the dialog that arranges them (none without a project), the user's settings. */
export interface RailScreenView extends RailView {
  readonly arrange: ArrangeView | null;
  readonly settings: SettingsView;
  readonly menu: RailMenuView;
}

/** The menu button: the kind of page the rail stands beside, and the button's words. */
export interface RailMenuView {
  readonly page: RailPage;
  readonly show: CatalogText;
  readonly hide: CatalogText;
}

export function railScreenViewOf(projects: readonly ProjectChoice[], locale: Locale, options: RailOptions = {}): RailScreenView {
  return {
    ...railViewOf(projects, locale, options),
    arrange: projects.length === 0 ? null : arrangeViewOf(projects),
    settings: settingsViewOf(locale),
    menu: { page: options.besideReport === true ? 'report' : 'home', show: catalogText('rail.show'), hide: catalogText('rail.hide') },
  };
}
