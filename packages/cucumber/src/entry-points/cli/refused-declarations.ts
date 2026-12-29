import { mountPointProblems } from '@semantic-cucumber/system/internal';
import { describeMountPointProblems } from '../../configuration/project/mount-point-messages';
import { mountPointsOf, type RunFileConfig } from '../../configuration/project/run-config';
import { resolveStack, stackMatrixOf } from '../../configuration/project/run-stacks';
import { secretNamesRefusal } from '../../configuration/project/secret-names';
import type { MessageKey, Translate } from '../../i18n';
import { RefusedInput } from '../../support/failures/refused-input';
import { declaredApplication } from '../../workspace/registry/applications/project-application';
import { projectProblemOf } from '../../workspace/registry/identity/declared-project';
import { uncomputedMountVariables } from './run/mount-variables';

export interface RefusedDeclaration {
  readonly declares: 'application' | 'health' | 'mountPoints' | 'mountVariables' | 'project' | 'secrets' | 'stacks';
  readonly refusal: string;
}

/**
 * What `semantic-cucumber.json` declares and no run can use, judged from the file alone: `run` starts nothing, `check`
 * fails. `derivedId`, the id the project has as long as it declares none.
 */
export function refusedDeclarations(config: RunFileConfig, translate: Translate<MessageKey>, derivedId: string): RefusedDeclaration[] {
  const unreadable = describeMountPointProblems(mountPointProblems(mountPointsOf(config)), translate);
  return refusals({
    application: refusalSaidBy(() => declaredApplication(config)),
    health: healthRefusal(config.env?.health, translate),
    mountPoints: unreadable.length > 0 ? unreadable.join('\n') : undefined,
    mountVariables: unreadable.length > 0 ? undefined : uncomputedMountVariables(config.mocks, translate),
    project: projectRefusal(config, translate, derivedId),
    secrets: secretNamesRefusal(config.secrets, translate),
  });
}

export function refusalOfDeclarations(config: RunFileConfig, translate: Translate<MessageKey>, derivedId: string): string | undefined {
  const refused = refusedDeclarations(config, translate, derivedId);
  return refused.length === 0 ? undefined : refused.map(({ refusal }) => refusal).join('\n');
}

/** Apart: a run given `--stack` plays it whatever the default one or the matrix say, and refuses those it is asked for. */
export function refusedStacks(config: RunFileConfig): RefusedDeclaration[] {
  return refusals({
    stacks: refusalSaidBy(() => {
      if (config.defaultStack !== undefined) resolveStack(config, undefined);
      if (config.matrix !== undefined) stackMatrixOf(config);
    }),
  });
}

export function projectRefusal(config: RunFileConfig, translate: Translate<MessageKey>, derivedId: string): string | undefined {
  const problem = projectProblemOf(config);
  if (problem === undefined) return undefined;
  if (problem === 'withoutId') return translate('configuration.projectWithoutId', { id: derivedId });
  return problem === 'emptyName' ? translate('configuration.projectNameEmpty') : translate('configuration.projectIdUnusable', { found: config.project?.id ?? '' });
}

function healthRefusal(health: string | undefined, translate: Translate<MessageKey>): string | undefined {
  if (health === undefined || (URL.canParse(health) && /^https?:$/.test(new URL(health).protocol))) return undefined;
  return translate('configuration.healthNotAnAddress', { found: health });
}

function refusals(found: Partial<Record<RefusedDeclaration['declares'], string | undefined>>): RefusedDeclaration[] {
  return Object.entries(found).flatMap(([declares, refusal]) => (refusal === undefined ? [] : [{ declares: declares as RefusedDeclaration['declares'], refusal }]));
}

function refusalSaidBy(read: () => unknown): string | undefined {
  try {
    read();
    return undefined;
  } catch (error) {
    if (error instanceof RefusedInput) return `✖ ${error.message}`;
    throw error;
  }
}
