import fs from 'node:fs';
import path from 'node:path';
import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import { loadRunConfig } from '../../../configuration/project/run-config';
import type { MessageKey, Translate } from '../../../i18n';
import { RefusedInput } from '../../../support/failures/refused-input';
import type { DeclaredProject } from '../../../workspace/registry/identity/declared-project';
import { drawnId, idDerivedFrom } from '../../../workspace/registry/identity/project-id';
import type { NamedProjectFolder } from '../../../workspace/registry/identity/project-identity';
import { projectName } from '../../../workspace/registry/project-name';
import { withEntryAppended } from '../commands/configuration-text';
import { projectRefusal } from '../refused-declarations';
import { hasMember, withMemberAdded, withMemberReplaced } from './json-text';
import type { Candidate, KnownBefore } from './known-project';
import type { Prompter } from './questions';
import { recognisedAmong } from './recognised-project';

export interface IdentitySources {
  readonly projectRoot: string;
  /** By `--name`. */
  readonly given: string | undefined;
  /** None in a script, where the name is then required. */
  readonly prompter: Prompter | undefined;
  readonly translate: Translate<MessageKey>;
  readonly knownBefore?: (project: NamedProjectFolder) => KnownBefore;
  readonly drawId?: () => string;
}

export interface ProjectIdentity {
  readonly id: string;
  readonly name: string;
  /** What the file already says of it. */
  readonly held: 'nothing' | 'id' | 'both';
  /** In a script, a project of this machine it may be a clone of: nobody was there to say so. */
  readonly resembles?: Pick<Candidate, 'id' | 'name'>;
}

/** Which project this is, asked or read before anything is written. */
export async function settleIdentity(sources: IdentitySources): Promise<ProjectIdentity> {
  const { projectRoot, translate } = sources;
  const packageName = projectName(projectRoot, projectRoot);
  const config = loadRunConfig(projectRoot);
  const refusal = projectRefusal(config, translate, idDerivedFrom(packageName));
  if (refusal !== undefined) throw new RefusedInput(refusal);
  const held = config.project as DeclaredProject | undefined;
  if (held?.name !== undefined) {
    const given = sources.given?.trim();
    if (given !== undefined && given !== held.name.trim()) throw new RefusedInput(translate('init.nameAlreadyChosen', { name: held.name }));
    return { id: held.id, name: held.name, held: 'both' };
  }
  if (held !== undefined) return { id: held.id, name: await nameGiven(sources, packageName), held: 'id' };
  const { playedHere, candidates } = sources.knownBefore?.({ path: projectRoot, name: packageName }) ?? { playedHere: false, candidates: [] };
  const recognised = sources.prompter === undefined ? undefined : await recognisedAmong(candidates, sources.prompter, translate);
  const name = await nameGiven(sources, recognised?.name ?? packageName);
  const id = recognised?.id ?? (playedHere ? idDerivedFrom(packageName) : (sources.drawId ?? drawnId)());
  return { id, name, held: 'nothing', ...(sources.prompter === undefined && candidates.length > 0 ? { resembles: candidates[0]! } : {}) };
}

// A person names the project, never the library: a script that gives no name is refused.
async function nameGiven({ given, prompter, translate }: IdentitySources, packageName: string): Promise<string> {
  const withoutScope = packageName.replace(/^@[^/]+\//, '');
  const validate = (answer: string) => (answer.trim() === '' ? translate('init.nameEmpty') : undefined);
  const name = (given ?? (await prompter?.input(translate('init.ask.name'), withoutScope, { validate })))?.trim();
  if (name === undefined || name === '') throw new RefusedInput(translate('init.nameMissing'));
  return name;
}

export function identitySaid({ id, held, resembles }: ProjectIdentity, translate: Translate<MessageKey>): string | undefined {
  if (held !== 'nothing') return undefined;
  return resembles === undefined ? translate('init.idStays', { id }) : translate('init.resembles', { id, name: resembles.name, known: resembles.id });
}

/** The text of `semantic-cucumber.json` with the identity, the rest as it was written; none when it says it all already. */
export function configurationWithIdentity(projectRoot: string, { id, name, held }: ProjectIdentity, others: Readonly<Record<string, unknown>> = {}): string | undefined {
  if (held === 'both') return undefined;
  const file = path.join(projectRoot, CONFIGURATION_FILE);
  if (!fs.existsSync(file)) return `${JSON.stringify({ project: { id, name }, ...others }, null, 2)}\n`;
  const text = fs.readFileSync(file, 'utf8');
  if (held === 'id') return withMemberAdded(text, ['project'], `"name": ${JSON.stringify(name)}`);
  return withEntryAppended(text, identityEntry({ id, name }));
}

/** The text of `semantic-cucumber.json` with this id, in place of the one it gave, the rest as it was written. */
export function configurationWithId(text: string, { id, name }: Pick<ProjectIdentity, 'id' | 'name'>): string {
  return hasMember(text, ['project']) ? withMemberReplaced(text, ['project'], 'id', JSON.stringify(id)) : withEntryAppended(text, identityEntry({ id, name }));
}

export function identityEntry({ id, name }: Pick<ProjectIdentity, 'id' | 'name'>): string {
  return `"project": { "id": ${JSON.stringify(id)}, "name": ${JSON.stringify(name)} }`;
}
