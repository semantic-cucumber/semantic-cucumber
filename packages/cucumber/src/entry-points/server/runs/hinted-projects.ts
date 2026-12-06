import type { HintedProject, ServiceExchanges } from '../../../model/judgements/application/application-exchanges';
import type { ProjectChoice } from '../../../workspace/registry/applications/project-choices';

/** The projects as the grouping hint reads them: where each is, its application, and what its last run exchanged. */
export function hintedProjectsOf(choices: readonly ProjectChoice[], exchangesOf: (choice: ProjectChoice) => ServiceExchanges): HintedProject[] {
  return choices.map((choice) => {
    const { events, http } = exchangesOf(choice);
    return {
      path: choice.path,
      name: choice.name,
      ...(choice.application !== undefined ? { application: choice.application } : {}),
      ...(events !== undefined ? { events } : {}),
      ...(http !== undefined ? { http } : {}),
    };
  });
}
