import type { MessageKey, Translate } from '../../../i18n';
import type { Candidate } from './known-project';
import type { Prompter } from './questions';

const NEW_PROJECT = '\u0000new';

/**
 * The project a person says this one is a clone of; none for a new one. The answer proposed is the safe one: yes when
 * the code proves the clone, or its history would start again, no for a mere namesake, or two histories would mix. The
 * other answer is confirmed, and the question asked again when it is not.
 */
export async function recognisedAmong(candidates: readonly Candidate[], prompter: Prompter, translate: Translate<MessageKey>): Promise<Candidate | undefined> {
  if (candidates.length === 0) return undefined;
  const proven = candidates.find((candidate) => candidate.proven);
  const yes = candidates.map((candidate) => ({
    value: candidate.id,
    name: candidates.length === 1 ? translate('init.known.yes') : translate('init.known.yesThisOne', { name: candidate.name }),
    ...(candidate.folder === undefined ? {} : { description: candidate.folder }),
  }));
  const no = { value: NEW_PROJECT, name: translate('init.known.no') };
  for (;;) {
    const answer = await prompter.select(questionOf(candidates, translate), proven === undefined ? [no, ...yes] : [...yes, no], proven?.id ?? NEW_PROJECT);
    const chosen = candidates.find(({ id }) => id === answer);
    if (await isMeant(chosen, proven, prompter, translate)) return chosen;
  }
}

function questionOf(candidates: readonly Candidate[], translate: Translate<MessageKey>): string {
  const [first] = candidates;
  const kind = first!.proven ? 'init.ask.clone' : 'init.ask.namesake';
  return candidates.length === 1 ? translate(kind, { name: first!.name }) : translate(`${kind}OfSeveral`);
}

async function isMeant(chosen: Candidate | undefined, proven: Candidate | undefined, prompter: Prompter, translate: Translate<MessageKey>): Promise<boolean> {
  if (chosen === undefined) return proven === undefined || prompter.confirm(translate('init.confirm.new', { name: proven.name }), false);
  return chosen.proven || prompter.confirm(translate('init.confirm.clone', { name: chosen.name }), false);
}
