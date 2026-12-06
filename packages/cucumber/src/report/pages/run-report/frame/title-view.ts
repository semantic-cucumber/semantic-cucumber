import type { MenuProject } from './project-menu';
import type { MenuService } from './title-menu-view';

/** What the title of a report shows, as Node knows it; how the page was opened, the browser adds (title-menu-view). */
export interface TitleView {
  readonly kind: 'execution' | 'analysis';
  readonly project: string | null;
  readonly services: readonly MenuService[];
  readonly projects: readonly MenuProject[];
}

export function titleViewOf(
  executed: boolean,
  project: string | null | undefined,
  services: readonly MenuService[],
  projects: readonly MenuProject[],
): TitleView {
  return { kind: executed ? 'execution' : 'analysis', project: project ?? null, services, projects };
}
