import { loadRunConfig, type RunFileConfig } from '../../configuration/project/run-config';
import { isHubUrl } from '../sharing/hub-url';

/** The repository a project's results are shared in, as its file declares it, or the address its file declares and the rule refuses. */
export interface HubDeclaration {
  readonly hub?: string;
  readonly refusedAddress?: string;
}

/**
 * Its application's repository, written in each of its services by the server, or its own when it stands alone. An
 * address the rule refuses is kept apart, to be shown, and never given to git.
 */
export function hubDeclarationOf(config: RunFileConfig): HubDeclaration {
  const { hub } = config;
  if (hub === undefined) return {};
  const address = typeof hub === 'string' ? hub.trim() : JSON.stringify(hub);
  if (address === '') return {};
  return isHubUrl(address) ? { hub: address } : { refusedAddress: address };
}

/** The repository of the project at `projectPath`, read anew at each page; a file the server cannot read declares none. */
export function projectHubDeclaration(projectPath: string): HubDeclaration {
  try {
    return hubDeclarationOf(loadRunConfig(projectPath));
  } catch {
    return {};
  }
}
