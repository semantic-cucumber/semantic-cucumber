import type { MessageKey, Translator } from '../../../../../i18n';
import type { SystemSite } from '../../../../../analysis/declarations/system-sites';
import type { EditorProject } from '../../../workspace/editor-project';
import type { WizardOption } from '../../../protocol';
import type { AskedStep } from '../../wizard-walk';
import { startingSuggestion, suggestionsOf, type Because } from './given-clues';
import { insertableParts } from '../definition-systems';

export type GivenIntentId =
  | 'entity'
  | 'mock'
  | 'apiError'
  | 'unknown'
  | 'apiDown'
  | 'data'
  | 'otherState'
  | 'resource'
  | 'declareActor'
  | 'actorRole'
  | 'actorProperty'
  | 'signedIn'
  | 'signedOut'
  | 'invalidCredentials'
  | 'scope';

export type StateIntentId = Extract<GivenIntentId, 'entity' | 'mock' | 'apiError' | 'unknown' | 'apiDown' | 'data' | 'otherState'>;

type Need = 'externalApi' | 'database' | 'system' | 'nothing';

interface IntentRule {
  readonly id: GivenIntentId;
  readonly tags: readonly string[];
  readonly clues?: RegExp;
  /** A failure or a refusal outweighs the verb of an answer the same step may hold: "no longer sells" is unknown, not a mock. */
  readonly weight: number;
  readonly needs: Need;
}

export const DATABASE_KINDS: ReadonlySet<string> = new Set(['SqlDatabase', 'DocumentDatabase', 'Cache']);
/** The system of these is declared on the way when the project has none; a resource's scope never is. */
const DECLARED_ON_THE_WAY: ReadonlySet<GivenIntentId> = new Set(['entity', 'mock', 'apiError', 'unknown', 'apiDown', 'data', 'otherState']);
export const STATE_INTENTS: ReadonlySet<GivenIntentId> = DECLARED_ON_THE_WAY;

const RULES: readonly IntentRule[] = [
  { id: 'entity', tags: ['entity'], clues: /\b(has|have|is|are|exists?|there (is|are)|no|without|following|contains?|recorded|paid)\b/i, weight: 2, needs: 'nothing' },
  { id: 'mock', tags: ['API'], clues: /\b(can|accepts?|answers?|returns?|sells?|grants?|serves?|knows?)\b/i, weight: 2, needs: 'externalApi' },
  { id: 'apiError', tags: ['API'], clues: /\b(refuses?|rejects?|errors?|denies|forbids?|fails? with)\b/i, weight: 3, needs: 'externalApi' },
  { id: 'unknown', tags: ['API'], clues: /\b(no longer|does not know|doesn't know|unknown|not found)\b/i, weight: 3, needs: 'externalApi' },
  { id: 'apiDown', tags: ['API'], clues: /\b(unavailable|down|unreachable|times? out|broken|cannot|can't|fails?)\b/i, weight: 3, needs: 'externalApi' },
  { id: 'data', tags: ['db'], clues: /\b(holds?|contains?|stores?|recorded|registered)\b/i, weight: 1, needs: 'database' },
  { id: 'otherState', tags: ['other'], weight: 0, needs: 'system' },
  { id: 'resource', tags: ['access'], clues: /\b(belongs? to|owned by|placed by|for another)\b/i, weight: 3, needs: 'system' },
  { id: 'declareActor', tags: ['actor'], clues: /^\s*[A-Z][\w-]* is an? \S+/, weight: 5, needs: 'nothing' },
  // « signed in as » a role, never an identity: « signed in as "alice@shop.test" » says who signs in.
  { id: 'actorRole', tags: ['actor', 'access'], clues: /\b((is|am|are) allowed to|ha(s|ve) the roles?|acts? as|signed in as an?)\b/i, weight: 4, needs: 'nothing' },
  { id: 'actorProperty', tags: ['actor'], clues: /\b(unknown to|not known (to|by)|(is|am) new to|ha(s|ve) never)\b/i, weight: 4, needs: 'nothing' },
  { id: 'signedIn', tags: ['actor', 'auth'], clues: /\b((is|am|are) (signed|logged) in|(is|am|are) connected)\b/i, weight: 3, needs: 'nothing' },
  { id: 'signedOut', tags: ['actor', 'auth'], clues: /\b(signed out|not signed in|not logged in|logged out|presents? no|no (credentials|token))\b/i, weight: 3, needs: 'nothing' },
  { id: 'invalidCredentials', tags: ['actor', 'auth'], clues: /\b(expired|invalid|wrong|revoked|tampered)\b/i, weight: 3, needs: 'nothing' },
  { id: 'scope', tags: ['actor', 'access'], clues: /\b(ha(s|ve) access|with access|access to|(is|am|are) allowed)\b/i, weight: 3, needs: 'nothing' },
];

/** What the author wants to do: the intents the step suggests first, with a chip per kind to filter them. */
export function givenIntentStep(project: EditorProject, stepText: string, translate: Translator): AskedStep {
  const offered = RULES.filter((rule) => DECLARED_ON_THE_WAY.has(rule.id) || isServed(rule.needs, project.systems));
  const suggestions = suggestionsOf(offered, project.systems, project.actorTypes, stepText);
  const option = (rule: IntentRule, because?: Because) => intentOption(rule, project.systems, translate, because);
  const suggested = suggestions.map(({ id, because }) => option(RULES.find((rule) => rule.id === id)!, because));
  const others = offered.filter((rule) => !suggestions.some(({ id }) => id === rule.id)).map((rule) => option(rule));
  return {
    kind: 'choice',
    id: 'intent',
    label: translate('editor.wizard.definition.intent.label'),
    question: translate('editor.wizard.definition.intent.question'),
    sections:
      suggested.length === 0
        ? [{ options: others }]
        : [
            { label: translate('editor.wizard.definition.suggested'), options: suggested },
            ...(others.length === 0 ? [] : [{ label: translate('editor.wizard.definition.everythingElse'), options: others }]),
          ],
    ...(suggestions.length > 0 && startingSuggestion(suggestions, 'data', 'resource') === undefined ? { startsUnchosen: true as const } : {}),
    pinned: [],
    filters: [...new Set(offered.flatMap((rule) => rule.tags.map((tag) => tagLabel(tag, translate))))],
    recall: (told) => told,
  };
}

/** What the fact is in the next system: the state intents the systems left can serve. */
export function stateIntentStep(index: number, remaining: readonly SystemSite[], translate: Translator): AskedStep {
  const intents = RULES.filter((rule) => STATE_INTENTS.has(rule.id) && isServed(rule.needs, remaining));
  return {
    kind: 'choice',
    id: `kind${index}`,
    label: translate('editor.wizard.definition.kind.label'),
    question: translate('editor.wizard.definition.kind.question'),
    sections: [{ options: intents.map((rule) => intentOption(rule, remaining, translate)) }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.kind.recall', { intent: told }),
  };
}

export function isApiIntent(id: GivenIntentId): boolean {
  return RULES.find((rule) => rule.id === id)?.needs === 'externalApi';
}

function intentOption(rule: IntentRule, systems: readonly SystemSite[], translate: Translator, because?: Because): WizardOption {
  const unserved = isServed(rule.needs, systems) ? undefined : translate(`editor.wizard.definition.intent.unserved.${rule.needs as Exclude<Need, 'nothing'>}`);
  const detail = [because === undefined ? undefined : becauseSaid(because, translate), unserved].filter((said) => said !== undefined).join(' · ');
  return {
    id: rule.id,
    label: translate(`editor.wizard.definition.intent.${rule.id}`),
    description: translate(`editor.wizard.definition.intent.${rule.id}.description`),
    ...(detail === '' ? {} : { detail }),
    tags: rule.tags.map((tag) => tagLabel(tag, translate)),
  };
}

function becauseSaid({ words, names }: Because, translate: Translator): string | undefined {
  if (words !== undefined && names !== undefined) return translate('editor.wizard.definition.intent.because.saysAndNames', { words, names });
  if (words !== undefined) return translate('editor.wizard.definition.intent.because.says', { words });
  if (names !== undefined) return translate('editor.wizard.definition.intent.because.names', { names });
  return undefined;
}

function tagLabel(tag: string, translate: Translator): string {
  return translate(`editor.wizard.definition.tag.${tag}` as MessageKey);
}

function isServed(need: Need, systems: readonly SystemSite[]): boolean {
  switch (need) {
    case 'externalApi':
      return systems.some((system) => system.kind === 'ExternalApi');
    case 'database':
      return systems.some((system) => DATABASE_KINDS.has(system.kind) && insertableParts(system).length > 0);
    case 'system':
      return systems.length > 0;
    case 'nothing':
      return true;
  }
}
