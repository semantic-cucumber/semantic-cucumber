import { RefusedInput } from '../../../support/failures/refused-input';
import { usableRunConfig, type RunFileConfig } from '../../../configuration/project/run-config';

/**
 * The application a project declares itself part of: the projects that give the same name make one. A
 * name and nothing else — no file of its own to keep in step —, committed with the project, so that every reader
 * and the CI group alike.
 */
export function declaredApplication(config: RunFileConfig): string | undefined {
  const { application } = config;
  if (application === undefined) return undefined;
  if (application.trim() === '') {
    throw new RefusedInput(`semantic-cucumber.json: "application" is ${JSON.stringify(application)}; expected the application's name, a non-empty string.`);
  }
  return application.trim();
}

/**
 * The application of the project at `projectPath`, read anew at each listing: a project moved to another changes
 * its group on the next page. A file the server cannot read leaves the project on its own rather than the page
 * broken; `run` is where its error is told.
 */
export function projectApplication(projectPath: string): string | undefined {
  try {
    return declaredApplication(usableRunConfig(projectPath));
  } catch {
    return undefined;
  }
}
