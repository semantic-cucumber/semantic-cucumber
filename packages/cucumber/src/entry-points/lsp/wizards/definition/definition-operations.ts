import type { MessageKey, Translator } from '../../../../i18n';
import type { NarrativeRole } from '../../../../vocabulary/steps/narrative-role';
import type { EditorProject } from '../../workspace/editor-project';
import type { WizardOption } from '../../protocol';
import type { AskedStep } from '../wizard-walk';

interface OperationIntent {
  readonly operation: string;
  readonly tags: readonly string[];
  readonly clues?: RegExp;
  /** A weaker clue loses to a stronger one the same step holds. */
  readonly weight: number;
}

/** What a Then checks: what the actor got back, what happened or did not, or what is true afterwards. */
type ThenGroup = 'answer' | 'effect' | 'state';

const THEN_GROUPS: readonly ThenGroup[] = ['answer', 'effect', 'state'];

// In the order they are offered: the answer, then the effects from the screen inwards, then the state.
const THEN_INTENTS: readonly (OperationIntent & { readonly group: ThenGroup })[] = [
  // A weaker clue: "is answered" is the Result, unless the step says more.
  { operation: 'Result', group: 'answer', tags: ['response'], clues: /\b(is answered|is given|gets)\b/i, weight: 2 },
  { operation: 'AccessDenied', group: 'answer', tags: ['response', 'screen'], clues: /\b(is refused|is denied|is forbidden|cannot)\b/i, weight: 3 },
  { operation: 'appears', group: 'effect', tags: ['screen'], clues: /\b(sees?|is shown|shows|displays?)\b/i, weight: 3 },
  { operation: 'requested', group: 'effect', tags: ['API'], clues: /\b(is asked to|is called|is requested)\b/i, weight: 3 },
  { operation: 'sent', group: 'effect', tags: ['message'], clues: /\b(announces?|publishes|(is|are) (sent|told|emailed|notified)|receives? an? (mail|email|message|notification))\b/i, weight: 3 },
  { operation: 'createdIn', group: 'effect', tags: ['db'], clues: /\b(is|are) (recorded|created|saved|stored|placed|added)\b/i, weight: 3 },
  { operation: 'updatedIn', group: 'effect', tags: ['db'], clues: /\b(is now|are now|becomes?|changes to|(is|are) (updated|changed|renamed))\b/i, weight: 3 },
  { operation: 'removedFrom', group: 'effect', tags: ['db'], clues: /\b((is|are) (removed|deleted)|no longer exists?|disappears?)\b/i, weight: 3 },
  { operation: 'holdsIn', group: 'state', tags: ['state'], clues: /\b(still|remains?|stays?)\b/i, weight: 3 },
];

const WHEN_INTENTS: readonly OperationIntent[] = [
  { operation: 'ActorPerforms', tags: [], weight: 0 },
  { operation: 'ActorInteractsWithUI', tags: ['screen'], weight: 0 },
  { operation: 'MessageReceived', tags: [], clues: /\b(events?|arrives?|is received|receives?|messages? (is |are )?(published|delivered|consumed|emitted))\b/i, weight: 3 },
];

/** What happens: the operations of the keyword, those the step suggests first, then those the project writes most. */
export function whenOperationStep(project: EditorProject, stepText: string, translate: Translator): AskedStep {
  const intents = project.isFront() ? WHEN_INTENTS : WHEN_INTENTS.filter((intent) => intent.operation !== 'ActorInteractsWithUI');
  return operationStep(project, { keyword: 'When', intents, stepText }, translate);
}

/**
 * What to check: the verbs the project can serve — a table verb for a database, `.shown` on a front —, those the step
 * suggests first. The checks after the first ask what else shows the fact, the answer the actor got being no fact.
 */
export function thenOperationStep(project: EditorProject, stepText: string, canServe: (operation: string) => boolean, index: number, translate: Translator, id?: string): AskedStep {
  const intents = THEN_INTENTS.filter((intent) => canServe(intent.operation) && (index === 1 || intent.group !== 'answer'));
  const offered = optionsOf(project, 'Then', intents, translate);
  const strongest = suggestedBy(intents, stepText)[0];
  const marked = offered.map((option) => (option.id === strongest ? { ...option, suggested: true as const } : option));
  const sections = THEN_GROUPS.map((group) => {
    const options = marked.filter((option) => intents.find((intent) => intent.operation === option.id)?.group === group);
    return { label: translate(`editor.wizard.definition.operation.group.${group}`), options: [...options.filter((option) => option.suggested), ...options.filter((option) => !option.suggested)] };
  }).filter((section) => section.options.length > 0);
  return {
    ...choiceOf('Then', sections, offered, translate),
    ...(index === 1
      ? {}
      : { id: `operation${index}`, question: translate('editor.wizard.definition.operation.another'), recall: (told: string) => translate('editor.wizard.definition.operation.also', { check: told }) }),
    ...(id === undefined ? {} : { id }),
  };
}

/** How many definitions write an operation: a Then.Fact writes each verb it chains. */
function usesOf(project: EditorProject, role: NarrativeRole, operation: string): number {
  return project.declarations.filter((declaration) => {
    if (role === 'outcome' && FACT_VERBS.has(operation)) return declaration.operation === 'Fact' && (declaration.checks ?? []).some((check) => check.verb === operation);
    // The analysis reads a refusal of the screen as a Result that expects it (lib 128): counted apart from the answers.
    if (role === 'outcome' && (operation === 'Result' || operation === 'AccessDenied')) return declaration.operation === 'Result' && (declaration.expectsRefusal === true) === (operation === 'AccessDenied');
    return declaration.role === role && declaration.operation === operation;
  }).length;
}

const FACT_VERBS: ReadonlySet<string> = new Set(['createdIn', 'updatedIn', 'removedFrom', 'requested', 'sent', 'appears', 'disappears', 'shown', 'holdsIn']);

/** The operations whose code is not the keyword followed by their name. */
const WRITTEN_APART: Readonly<Record<string, string>> = { Result: 'Then.Result(…).of', AccessDenied: 'Then.UI.AccessDenied' };

/** Each operation as an option: what it does, the code it writes and how often the project writes it. */
function optionsOf(project: EditorProject, keyword: 'When' | 'Then', intents: readonly OperationIntent[], translate: Translator): WizardOption[] {
  const role: NarrativeRole = keyword === 'When' ? 'action' : 'outcome';
  const written = (operation: string) => {
    if (keyword === 'Then' && FACT_VERBS.has(operation)) return `Then.Fact(…).${operation}`;
    return WRITTEN_APART[operation] ?? `${keyword}.${operation}`;
  };
  return intents.map((intent) => ({
    id: intent.operation,
    label: translate(`editor.wizard.definition.operation.${intent.operation}` as MessageKey),
    description: translate('editor.wizard.definition.operation.used', { operation: written(intent.operation), count: usesOf(project, role, intent.operation) }),
    detail: translate(`editor.wizard.definition.operation.${intent.operation}.detail` as MessageKey),
    tags: intent.tags,
  }));
}

/** The operations the step's words point to, the strongest clue first. */
function suggestedBy(intents: readonly OperationIntent[], stepText: string): string[] {
  return intents
    .map((intent) => ({ operation: intent.operation, score: intent.clues?.test(stepText) === true ? intent.weight : 0 }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .map(({ operation }) => operation);
}

function operationStep(project: EditorProject, walked: { keyword: 'When'; intents: readonly OperationIntent[]; stepText: string }, translate: Translator): AskedStep {
  const { keyword, intents, stepText } = walked;
  const used = (operation: string) => usesOf(project, 'action', operation);
  const offered = optionsOf(project, keyword, [...intents].sort((left, right) => used(right.operation) - used(left.operation)), translate);
  const suggested = suggestedBy(intents, stepText).map((operation) => offered.find((option) => option.id === operation)!);
  const sections =
    suggested.length === 0
      ? [{ options: offered }]
      : [
          { label: translate('editor.wizard.definition.suggested'), options: suggested },
          ...(suggested.length === offered.length ? [] : [{ label: translate('editor.wizard.definition.everythingElse'), options: offered.filter((option) => !suggested.includes(option)) }]),
        ];
  return choiceOf(keyword, sections, offered, translate);
}

function choiceOf(keyword: 'When' | 'Then', sections: readonly { readonly label?: string; readonly options: readonly WizardOption[] }[], offered: readonly WizardOption[], translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'operation',
    label: translate(`editor.wizard.definition.operation.label.${keyword}`),
    question: translate(`editor.wizard.definition.operation.question.${keyword}`),
    sections,
    pinned: [],
    filters: [...new Set(offered.flatMap((option) => option.tags))],
    recall: (told) => told,
  };
}
