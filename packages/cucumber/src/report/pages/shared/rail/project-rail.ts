import type { MessageKey } from '../../../../i18n/catalogs';
import type { Locale } from '../../../../i18n/locale';
import type { Translate as CoreTranslate } from '../../../../i18n/translate';
import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import { renderScreenOrNothing } from '../../../shell/start/render-screen';
import { pageContextOf, type Translate } from '../../../shell/start/page-context';
import { displayByDefault, RAIL_RESTORE_SCRIPT } from './rail-display';
import { RailScreen } from './RailScreen';
import { railScreenViewOf } from './rail-screen-view';
import type { RailOptions } from './rail-view';

/**
 * The rail, written by its components in the page's language and taken over by the components' script, which the
 * page carries once at its foot (`serverPageClient`, or the report's own).
 */
export function projectRail(projects: readonly ProjectChoice[], translate: CoreTranslate<MessageKey>, locale: Locale, options: RailOptions = {}): string {
  const view = railScreenViewOf(projects, locale, options);
  const page = options.besideReport === true ? 'report' : 'home';
  return `<aside class="rail" data-rail="${displayByDefault(page)}" data-rail-page="${page}" data-screen="rail" data-screen-locale="${locale}">${renderScreenOrNothing(RailScreen, view, pageContextOf(locale, translate as Translate))}</aside><script>${RAIL_RESTORE_SCRIPT}</script>`;
}

// Forgetting the only project would leave the home empty.
export function forgettableIdOf(projects: readonly ProjectChoice[]): string | null {
  const current = projects.find((choice) => choice.current);
  return current !== undefined && current.id !== '' && projects.length > 1 ? current.id : null;
}

/** The projects of the rail: the registry's, in its order, the current one added first when the registry lacks it. */
export function railProjects(projects: readonly ProjectChoice[], project?: string, projectPath?: string): readonly ProjectChoice[] {
  if (project === undefined || projects.some((choice) => choice.current)) return projects;
  return [{ id: '', name: project, path: projectPath ?? project, current: true }, ...projects];
}
