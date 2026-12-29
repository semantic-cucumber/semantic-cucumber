import { mountPointsOf, usableRunConfig } from '../../../configuration/project/run-config';
import { check } from '../../../model/check';
import type { ProjectSources } from '../../../analysis/sources/project-sources';
import { EditorProject } from './editor-project';

/** The project as the editor reads it: its suite analysed with the mount points its `semantic-cucumber.json` declares. */
export function analysedProject(suiteRoot: string, projectRoot: string, sources: ProjectSources): EditorProject {
  return new EditorProject(suiteRoot, projectRoot, check({ root: suiteRoot, sources, mountPoints: mountPointsOf(usableRunConfig(projectRoot)) }), sources);
}
