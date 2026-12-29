import { resolvedMount } from '@semantic-cucumber/system/internal';
import type { MessageKey, Translate } from '../../../i18n';
import type { MocksConfig } from '../../../configuration/project/run-config';

export interface MountVariables {
  /** The application's variables, set to where it reaches each mounted backend. */
  readonly values: Readonly<Record<string, string>>;
  /** The variables nothing says how the application reaches. */
  readonly problems: readonly { readonly backend: string; readonly variable: string }[];
}

export function uncomputedMountVariables(mocks: MocksConfig | undefined, translate: Translate<MessageKey>): string | undefined {
  const { problems } = mountVariables(mocks);
  if (problems.length === 0) return undefined;
  return problems.map(({ backend, variable }) => `✖ ${translate('run.mountPoints.overridesWithoutSeenByApp', { backend, variable })}`).join('\n');
}

/**
 * What `overrides` hands the application: the mock server as it reaches it, and the mount point's path. Written once,
 * the prefix cannot differ between the library's mocks and the application's calls.
 */
export function mountVariables(mocks: MocksConfig | undefined): MountVariables {
  const values: Record<string, string> = {};
  const problems: { backend: string; variable: string }[] = [];
  for (const [backend, mount] of Object.entries(mocks?.mountPoints ?? {})) {
    if (mount.overrides === undefined) continue;
    const { server, prefix } = resolvedMount(mount.at);
    const reached = mount.seenByApp ?? (server === undefined ? mocks?.seenByApp : server);
    if (reached === undefined) problems.push({ backend, variable: mount.overrides });
    else values[mount.overrides] = `${reached.replace(/\/+$/, '')}${prefix}`;
  }
  return { values, problems };
}
