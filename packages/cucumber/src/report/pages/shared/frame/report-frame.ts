import { CATALOGS, createTranslator } from '../../../../i18n';
import type { Locale } from '../../../../i18n/locale';
import type { GroupingHint } from '../../../../model/judgements/application/application-exchanges';
import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import { projectRail, railProjects } from '../rail/project-rail';
import { frameTitle, projectTitle } from './frame-bar';

/** The project a report shows, as the frame names it. */
export interface FramedProject {
  readonly name: string;
  readonly path: string;
}

/** The rail of the server's home, this project marked, and the project's name for the report's bar: the frame its home has. */
export function reportFrameOf(choices: readonly ProjectChoice[], project: FramedProject, locale: Locale, hint?: GroupingHint): { rail: string; title: string } {
  const translate = createTranslator(CATALOGS[locale], locale);
  const projects = railProjects(choices, project.name, project.path);
  const current = projects.find((choice) => choice.current);
  return {
    rail: projectRail(projects, translate, locale, { besideReport: true, ...(hint === undefined ? {} : { hint }) }),
    title: frameTitle(projectTitle(current, project.name)),
  };
}
