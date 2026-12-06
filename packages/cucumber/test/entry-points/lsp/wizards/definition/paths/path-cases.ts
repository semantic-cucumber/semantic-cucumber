import type { WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';

/**
 * The answers that decide what kind of definition is written, kept as given: the others name something of the project
 * (a system, a use case, a file) and are told only as existing or new.
 */
const DECIDING = new Set([
  'intent',
  'kind',
  'operation',
  'occurrence',
  'answer',
  'budget',
  'nature',
  'access',
  'reads',
  'systemKind',
  'more',
  'check',
  'refusal',
  'elementKind',
  'pageAccess',
]);

/** Answers naming something to create rather than something the project has. */
const CREATING = new Set(['new', 'newSystem', 'rewrite']);

/** Answers naming a whole system rather than one of its parts. */
const WHOLE = new Set(['whole']);

/** The questions whose answer only says where, or who among several: they do not change the kind of definition. */
const PLACING =
  /^(file|fileName|acting|resource|scope|scopeLabel|motif|propertyName|roles|actorStep|systemName|operationName|route|topic|message|table|key|payload|rows|status|duration|eventId|eventConstant|newProducer|newTopic|accessTarget|pageName|pageRoute|pageScope|elementKey|elementName|elementFinder)$/;

/** The kind of definition a path writes: its keyword, and what the deciding answers make of it, in the order given. */
export function caseOf(keyword: string, migrating: boolean, answers: WizardAnswers): string {
  const told = answers.flatMap(([id, value]) => {
    const question = id.replace(/\d+$/, '');
    const round = /\d+$/.exec(id)?.[0];
    const prefix = round !== undefined && round !== '1' ? `#${round} ` : '';
    if (DECIDING.has(question)) return [`${prefix}${question}=${value}`];
    if (PLACING.test(question)) return [];
    if (CREATING.has(value)) return [`${prefix}${question}=new`];
    if (WHOLE.has(value)) return [`${prefix}${question}=whole`];
    return [`${prefix}${question}=${question === 'target' && value.includes('.') ? 'existing part' : 'existing'}`];
  });
  return [migrating ? `${keyword} (migrated)` : keyword, ...told].join(' · ');
}
