import { loadRunConfig, type RunFileConfig } from '../../configuration/project/run-config';

/**
 * The repository a project's results are shared in: its application's, written in each of its services by
 * the server, or its own when it stands alone. A git URL, committed with the project like its application.
 */
export function declaredHub(config: RunFileConfig): string | undefined {
  const { hub } = config;
  if (hub === undefined) return undefined;
  if (typeof hub !== 'string' || hub.trim() === '') {
    throw new Error(`semantic-cucumber.json: "hub" is ${JSON.stringify(hub)}; expected the URL of a git repository, a non-empty string.`);
  }
  return hub.trim();
}

/** The repository of the project at `projectPath`, read anew at each page; a file the server cannot read declares none. */
export function projectHub(projectPath: string): string | undefined {
  try {
    return declaredHub(loadRunConfig(projectPath));
  } catch {
    return undefined;
  }
}
