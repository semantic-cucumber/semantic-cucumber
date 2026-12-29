import type { MessageKey, Translate } from '../../../../i18n';
import type { ProjectSnapshot } from '../../../../workspace/history/trends/project-snapshot';
import { localDateTime } from '../../../../workspace/registry/local-date-time';
import type { Choice, Prompter } from '../../generate/questions';
import type { FormerId, IdentityDoubt, OtherAddress } from './identity-doubt';

/** What a person said of the project, confirmed with all it entails. */
export type IdentityDecision =
  | { readonly kind: 'anotherProject'; readonly newId: string }
  | { readonly kind: 'sameProject' }
  | { readonly kind: 'itsOwnRuns' }
  | { readonly kind: 'someOfTheRuns'; readonly taken: readonly ProjectSnapshot[] }
  | { readonly kind: 'changedByMistake' }
  | { readonly kind: 'uselessRuns' }
  | { readonly kind: 'branchAlone' }
  | { readonly kind: 'unknown' };

export type ConfirmedDecision = Exclude<IdentityDecision, { kind: 'unknown' }>;

type Situation = Exclude<IdentityDecision['kind'], 'someOfTheRuns'> | 'anotherProjectsRuns';

/** First the situation the person is in, then what it needs, then all it entails to confirm; no brings the first question back. */
export async function askIdentity(doubt: IdentityDoubt, newId: string, prompter: Prompter, translate: Translate<MessageKey>): Promise<IdentityDecision> {
  for (;;) {
    const decision = doubt.kind === 'otherAddress' ? await askOtherAddress(doubt, newId, prompter, translate) : await askFormerId(doubt, prompter, translate);
    if (decision.kind === 'unknown') return decision;
    if (await isConfirmed(entailed(doubt, decision, translate), prompter, translate)) return decision;
  }
}

// Listed rather than typed: the library that asks takes "y" alone for a yes, whatever the language.
async function isConfirmed(said: string, prompter: Prompter, translate: Translate<MessageKey>): Promise<boolean> {
  const answers = [{ value: 'no', name: translate('identity.goOn.no') }, { value: 'yes', name: translate('identity.goOn.yes') }] as const;
  return (await prompter.select<'no' | 'yes'>(`${said}\n`, answers)) === 'yes';
}

async function askOtherAddress({ name, origin, other }: OtherAddress, newId: string, prompter: Prompter, translate: Translate<MessageKey>): Promise<IdentityDecision> {
  const question = translate('identity.ask.otherAddress', { name, address: addressSaid(origin, translate), other: other.name, otherAddress: addressSaid(other, translate) });
  const situation = await prompter.select(question, situations(['anotherProject', 'sameProject', 'unknown'], { other: other.name }, translate));
  return situation === 'anotherProject' ? { kind: 'anotherProject', newId } : { kind: situation };
}

const AFTER_A_CORRECTION = ['itsOwnRuns', 'anotherProjectsRuns', 'changedByMistake', 'uselessRuns', 'unknown'] as const;
const ACROSS_BRANCHES = ['itsOwnRuns', 'branchAlone', 'anotherProjectsRuns', 'unknown'] as const;

function addressSaid({ repository, pathInRepository }: { readonly repository?: string; readonly pathInRepository?: string }, translate: Translate<MessageKey>): string {
  const address = repository ?? translate('identity.noAddress');
  if (pathInRepository === undefined) return address;
  return `${address}, ${pathInRepository === '' ? translate('identity.atTheRoot') : translate('identity.inFolder', { folder: pathInRepository })}`;
}

async function askFormerId(doubt: FormerId, prompter: Prompter, translate: Translate<MessageKey>): Promise<IdentityDecision> {
  const { name, id, formerId, runs, playedElsewhere, isOfAnotherProject, isAcrossBranches } = doubt;
  if (isOfAnotherProject) return askWhichRuns(doubt, prompter, translate);
  const question = translate('identity.ask.formerId', { name, id, formerId, count: runs.length, elsewhere: playedElsewhere.size, last: localDateTime(runs[0]!.at) });
  const situation = await prompter.select(question, situations(isAcrossBranches ? ACROSS_BRANCHES : AFTER_A_CORRECTION, {}, translate));
  return situation === 'anotherProjectsRuns' ? askWhichRuns(doubt, prompter, translate) : { kind: situation };
}

async function askWhichRuns({ name, formerId, runs, playedElsewhere }: FormerId, prompter: Prompter, translate: Translate<MessageKey>): Promise<IdentityDecision> {
  const choices = runs.map((run, index) => ({ value: String(index), name: `${runSaid(run)}${playedElsewhere.has(run) ? `  (${translate('identity.playedElsewhere')})` : ''}` }));
  const ticked = await prompter.choose(translate('identity.ask.whichRuns', { name, formerId }), choices);
  return { kind: 'someOfTheRuns', taken: ticked.map((index) => runs[Number(index)]!) };
}

function runSaid({ at, revision, played }: ProjectSnapshot): string {
  return [localDateTime(at), revision.branch, played.stack, revision.subject ?? revision.commit?.slice(0, 7)].filter((part) => part !== undefined && part !== null && part !== '').join('  ');
}

function situations<Kind extends Situation>(kinds: readonly Kind[], values: Readonly<Record<string, string>>, translate: Translate<MessageKey>): Choice<Kind>[] {
  return kinds.map((kind) => ({ value: kind, name: translate(`identity.situation.${kind}`, values) }));
}

function entailed(doubt: IdentityDoubt, decision: ConfirmedDecision, translate: Translate<MessageKey>): string {
  if (doubt.kind === 'otherAddress') {
    const values = { name: doubt.name, id: doubt.id, address: addressSaid(doubt.origin, translate), other: doubt.other.name };
    return decision.kind === 'anotherProject' ? translate('identity.entails.anotherProject', { ...values, newId: decision.newId }) : translate(doubt.origin.repository === undefined ? 'identity.entails.sameProjectByCommits' : 'identity.entails.sameProject', values);
  }
  if (decision.kind === 'anotherProject' || decision.kind === 'sameProject') throw new Error(`${decision.kind} answers no question on a former id`);
  const { name, id, formerId, runs, otherClones } = doubt;
  if (decision.kind !== 'someOfTheRuns') {
    const clones = otherClones.length === 0 || decision.kind === 'changedByMistake' || decision.kind === 'branchAlone' ? [] : [translate('identity.entails.otherClones', { formerId, folders: otherClones.join(', ') })];
    return [translate(`identity.entails.${decision.kind}`, { name, id, formerId, count: runs.length }), ...clones].join('\n  ');
  }
  const taken = decision.taken.length;
  return taken === 0 ? translate('identity.entails.noRun', { name, formerId, count: runs.length }) : translate('identity.entails.someOfTheRuns', { name, id, formerId, count: taken, left: runs.length - taken });
}
