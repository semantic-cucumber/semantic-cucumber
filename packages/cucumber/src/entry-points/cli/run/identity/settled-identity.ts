import { runsUnderCi } from '../../../../workspace/history/ci-environment';
import { drawnId } from '../../../../workspace/registry/identity/project-id';
import type { NamedProjectFolder } from '../../../../workspace/registry/identity/project-identity';
import { projectInPlace } from '../../../../workspace/registry/project-in-place';
import { registryAllowed } from '../../../../workspace/registry/registration';
import { isTemporaryFolder } from '../../../../workspace/registry/temporary-folder';
import type { ProjectsAccess } from '../../../../workspace/registry/user-registry';
import { isPartialRun } from '../../../../configuration/project/run-filter';
import { playsAStackOfAMatrix } from '../../../../configuration/project/run-variables';
import type { MessageKey, Translate } from '../../../../i18n';
import type { Console } from '../../console';
import type { Prompter } from '../../generate/questions';
import type { RunOptions } from '../run-options';
import { applyIdentity } from './identity-decision';
import { identityDoubtOf, type IdentityDoubt } from './identity-doubt';
import { askIdentity } from './identity-questions';

export interface IdentityContext {
  readonly options: RunOptions;
  readonly cwd: string;
  readonly console: Console;
  readonly translate: Translate<MessageKey>;
  readonly projects: ProjectsAccess;
  /** None where nobody can answer: an editor, a script. */
  readonly prompter: (() => Promise<Prompter>) | undefined;
}

/**
 * Whether the run may start: what the library cannot tell of the project is asked first, since a run joins a history
 * for good. A run that joins none is never held up.
 */
export async function settledIdentity(context: IdentityContext): Promise<boolean> {
  const { projects } = context;
  const project = projectOfTheHistory(context);
  if (project === undefined) return true;
  for (let doubt = identityDoubtOf(project, projects); doubt !== undefined; doubt = identityDoubtOf(project, projects)) {
    if (context.prompter === undefined) return startsUnanswered(doubt, context);
    if (!(await isResolved(doubt, project, await context.prompter(), context))) return false;
  }
  return true;
}

// From a branch to another, both ids are the project's: the run joins the history of its branch, which is asked about later.
function startsUnanswered(doubt: IdentityDoubt, { console, translate }: IdentityContext): boolean {
  const { name, id } = doubt;
  if (doubt.kind === 'otherAddress') console.err(translate('identity.noTerminal.otherAddress', { name, other: doubt.other.name }));
  else console.err(translate(doubt.isAcrossBranches ? 'identity.noTerminal.acrossBranches' : 'identity.noTerminal.formerId', { name, formerId: doubt.formerId, id }));
  return doubt.kind === 'formerId' && doubt.isAcrossBranches;
}

/** Whether the run may go on: answered and done, or to be asked again. */
async function isResolved(doubt: IdentityDoubt, project: NamedProjectFolder, prompter: Prompter, { console, translate, projects }: IdentityContext): Promise<boolean> {
  const decision = await askIdentity(doubt, drawnId(), prompter, translate);
  if (decision.kind === 'unknown') {
    console.err(translate('identity.stopped'));
    return false;
  }
  const notApplied = applyIdentity(doubt, decision, project, projects);
  if (notApplied !== undefined) console.err(translate(`identity.${notApplied}`));
  else if (decision.kind === 'anotherProject' || decision.kind === 'changedByMistake') console.out(translate('identity.fileWritten'));
  return notApplied !== 'laterVersion';
}

function projectOfTheHistory({ options, cwd, projects }: IdentityContext): NamedProjectFolder | undefined {
  // Each stack of a matrix is a run of its own, started by one that already asked.
  if (!registryAllowed(projects.env) || runsUnderCi(projects.env) || isPartialRun(options.targets, options.tags) || playsAStackOfAMatrix(process.env)) return undefined;
  const project = projectInPlace({ cwd, root: options.sources.root, rootGiven: options.sources.rootGiven });
  return project === undefined || isTemporaryFolder(project.path, projects.temporaryRoots ?? []) ? undefined : project;
}
