import fs from 'node:fs';
import path from 'node:path';
import { CONFIGURATION_FILE } from '../../../../configuration/project/schema/configuration-file';
import { replaceFile } from '../../../../support/files/replaced-file';
import { gitRunner } from '../../../../workspace/history/git-run';
import { readableStore, type ProjectStore } from '../../../../workspace/history/project-store';
import { machineStoreRoot } from '../../../../workspace/history/run-history';
import { descriptionOf } from '../../../../workspace/history/store-seeding';
import type { ProjectSnapshot } from '../../../../workspace/history/trends/project-snapshot';
import type { NamedProjectFolder } from '../../../../workspace/registry/identity/project-identity';
import { originOf } from '../../../../workspace/registry/identity/project-origin';
import { ProjectRegistry } from '../../../../workspace/registry/project-registry';
import type { ProjectsAccess } from '../../../../workspace/registry/user-registry';
import { bringEveryRun, bringSomeRuns } from '../../../../workspace/sharing/store-merge';
import { configurationWithId } from '../../generate/project-identity';
import type { FormerId, IdentityDoubt } from './identity-doubt';
import type { ConfirmedDecision } from './identity-questions';

/** Why a confirmed answer was not carried out: nothing was then changed. */
export type NotApplied = 'historyMoved' | 'laterVersion';

/** Does what a person confirmed, and that alone; answers why when it cannot. */
export function applyIdentity(doubt: IdentityDoubt, decision: ConfirmedDecision, project: NamedProjectFolder, access: ProjectsAccess): NotApplied | undefined {
  const store = readableStore(machineStoreRoot(access))!;
  if (doubt.kind === 'otherAddress') {
    if (decision.kind === 'anotherProject') writeId(project, decision.newId);
    else store.acceptOrigin(doubt.id, doubt.origin);
    return undefined;
  }
  if (decision.kind === 'changedByMistake') {
    writeId(project, doubt.formerId);
    return undefined;
  }
  if (decision.kind === 'branchAlone') {
    new ProjectRegistry(access.file).forgetFormerId(project.path, doubt.formerId);
    return undefined;
  }
  const notApplied = decision.kind === 'someOfTheRuns' ? takeSomeRuns(store, project, doubt, decision.taken) : emptyFormerId(store, project, doubt, decision.kind === 'itsOwnRuns');
  if (notApplied === undefined) new ProjectRegistry(access.file).forgetFormerId(project.path, doubt.formerId, decision.kind === 'itsOwnRuns' ? [doubt.id, doubt.formerId] : undefined);
  return notApplied;
}

/** Deletes what the former id keeps, its runs brought first when they are the project's: only what was shown, and all of it read. */
function emptyFormerId(store: ProjectStore, project: NamedProjectFolder, { id, formerId, content }: FormerId, runsAreItsOwn: boolean): NotApplied | undefined {
  if (store.history.holdsUnreadLines(formerId)) return 'laterVersion';
  const deleted = store.deleteProject(formerId, () => {
    if (store.history.contentOf(formerId) !== content) return false;
    if (!runsAreItsOwn) return true;
    describeOnce(store, id, project);
    bringEveryRun(store, formerId, id);
    return true;
  });
  return deleted ? undefined : 'historyMoved';
}

function takeSomeRuns(store: ProjectStore, project: NamedProjectFolder, { id, formerId }: FormerId, taken: readonly ProjectSnapshot[]): undefined {
  if (taken.length === 0) return undefined;
  describeOnce(store, id, project);
  bringSomeRuns(store, formerId, id, taken);
  return undefined;
}

function describeOnce(store: ProjectStore, id: string, project: NamedProjectFolder): void {
  if (store.described(id) === undefined) store.describe(descriptionOf(project, originOf(gitRunner(project.path))));
}

function writeId(project: NamedProjectFolder, id: string): void {
  const file = path.join(project.path, CONFIGURATION_FILE);
  replaceFile(file, configurationWithId(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{\n}\n', { id, name: project.name }));
}
