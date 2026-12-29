import type { Translator } from '../../../../../i18n';
import type { SystemSite } from '../../../../../analysis/declarations/system-sites';
import type { GivenFacet, Preparation } from '../../../../../authoring/templates/definition-source';
import { contentStep, type PhraseValue } from '../../content-step';
import type { EditorProject } from '../../../workspace/editor-project';
import { DATABASE_KINDS, isApiIntent, stateIntentStep, type StateIntentId } from './given-intents';
import { namedTargetsIn } from './given-clues';
import type { WizardOption } from '../../../protocol';
import { NEW_SYSTEM, newSystemNoun, newSystemOption, systemDeclared, type NewSystemKind, type SystemDeclared } from '../systems/system-declaration';
import { insertableParts, knownParts } from '../definition-systems';
import { facetOf } from '../../../workspace/touched-systems';
import { translateOr } from '../../../views/view-texts';
import { Pending, type AskedStep } from '../../wizard-walk';

const MORE = 'more';
const ANSWERS = ['succeeds', 'unknownResource', 'failsWith', 'unavailable'] as const;
const STATUSES = [400, 401, 403, 404, 409, 422, 500, 502, 503] as const;
const API_PREPARATIONS: Readonly<Record<'mock' | 'unknown' | 'apiDown', Preparation>> = {
  mock: { kind: 'succeeds' },
  unknown: { kind: 'unknownResource' },
  apiDown: { kind: 'unavailable' },
};

/** Thrown while the facets are asked: the preview shows those known so far. */
export class PendingFacets extends Pending {
  constructor(
    step: AskedStep,
    readonly facets: readonly GivenFacet[],
  ) {
    super(step);
  }
}

interface Placed {
  readonly facet: GivenFacet;
  readonly system: string;
  readonly declared?: SystemDeclared;
}

/** The facets of the fact, and the systems declared on the way, written before the definition that imports them. */
export interface StateSetUp {
  readonly facets: readonly GivenFacet[];
  readonly declares: readonly SystemDeclared[];
}

const NEW_SYSTEM_KINDS: Readonly<Record<StateIntentId, readonly NewSystemKind[]>> = {
  entity: ['ExternalApi', 'SqlDatabase', 'DocumentDatabase'],
  mock: ['ExternalApi'],
  apiError: ['ExternalApi'],
  unknown: ['ExternalApi'],
  apiDown: ['ExternalApi'],
  data: ['SqlDatabase', 'DocumentDatabase'],
  otherState: ['ExternalApi', 'SqlDatabase', 'DocumentDatabase'],
};

/**
 * A fact may live in several systems (lib 065): one facet per system, never two in the same one, which the library
 * refuses. A business entity stays one: its next facet is asked as the first, wherever it lives.
 */
export function stateFacets(firstIntent: StateIntentId, stepText: string, values: readonly PhraseValue[], project: EditorProject, ask: (step: AskedStep) => string, translate: Translator): StateSetUp {
  const facets: GivenFacet[] = [];
  const declares: SystemDeclared[] = [];
  const used = new Set<string>();
  const askShowing = (shown: readonly GivenFacet[]) => (step: AskedStep) => {
    try {
      return ask(step);
    } catch (pending) {
      // A system being declared shows its own declaration.
      const showsFacets = pending instanceof Pending && !(pending instanceof PendingFacets) && pending.sketch.preview === undefined && shown.length > 0;
      throw showsFacets ? new PendingFacets(pending.step, shown) : pending;
    }
  };
  const named = namedTargetsIn(stepText, project.systems, project.actorTypes);
  let intent = firstIntent;
  for (let index = 1; ; index += 1) {
    const available = namedFirst(project.systems.filter((candidate) => !used.has(candidate.variable)), named);
    const placed = facetFor(intent, index, project, available, named, askShowing([...facets]), translate);
    const preparation = withContent(placed.facet.preparation, index, placed.system, values, askShowing([...facets, placed.facet]), translate);
    facets.push({ ...placed.facet, preparation });
    if (placed.declared !== undefined) declares.push(placed.declared);
    used.add(placed.system);
    const remaining = project.systems.filter((candidate) => !used.has(candidate.variable));
    if (remaining.length === 0 || askShowing([...facets])(moreStep(index, translate)) !== MORE) return { facets, declares };
    intent = firstIntent === 'entity' ? 'entity' : (askShowing([...facets])(stateIntentStep(index + 1, remaining, translate)) as StateIntentId);
  }
}

function facetFor(intent: StateIntentId, index: number, project: EditorProject, available: readonly SystemSite[], named: ReadonlySet<string>, ask: (step: AskedStep) => string, translate: Translator): Placed {
  const kinds = NEW_SYSTEM_KINDS[intent];
  const chosen = ask({
    kind: 'choice',
    id: `target${index}`,
    label: translate('editor.wizard.definition.target.label'),
    question: translate(`editor.wizard.definition.target.question.${intent}`),
    sections: targetSections(intent, project, available, named, translate),
    pinned: [newSystemOption(translate)],
    filters: [],
    recall: (told, answer) => {
      if (answer !== NEW_SYSTEM) return translate(`editor.wizard.definition.target.recall.${intent}`, { target: told });
      // Several kinds: the kind asked next tells it better.
      return kinds.length === 1 ? translate(`editor.wizard.definition.target.recall.${intent}`, { target: newSystemNoun(kinds[0]!, translate) }) : '';
    },
  });
  const declared = chosen === NEW_SYSTEM ? systemDeclared(index, kinds, project, ask, translate) : undefined;
  const target = declared?.target ?? chosen;
  const [system = target, ...rest] = target.split('.');
  const part = rest.join('.');
  const kind = declared?.kind ?? project.systems.find((candidate) => candidate.variable === system)?.kind;
  const placedIn = (preparation: Preparation, onSystem = false): Placed => ({
    facet: { expression: onSystem ? system : target, parameter: onSystem ? system : part, preparation },
    system,
    ...(declared === undefined ? {} : { declared }),
  });
  if (intent === 'data' || (intent === 'entity' && kind !== undefined && DATABASE_KINDS.has(kind))) return placedIn({ kind: 'insert', part }, true);
  if (intent === 'otherState' || (intent === 'entity' && kind !== 'ExternalApi')) return placedIn({ kind: 'written' }, true);
  if (intent === 'entity') return placedIn(answered(ask(answerStep(index, system, translate)), index, ask, translate));
  return placedIn(intent === 'apiError' ? { kind: 'failsWith', status: Number(ask(statusStep(index, translate))) } : API_PREPARATIONS[intent]);
}

/** What a mock answers or a table gets: typed in the walk, or left for later — the empty place the code keeps is listed. */
function withContent(preparation: Preparation, index: number, system: string, values: readonly PhraseValue[], ask: (step: AskedStep) => string, translate: Translator): Preparation {
  if (preparation.kind !== 'succeeds' && preparation.kind !== 'insert') return preparation;
  const isAnswer = preparation.kind === 'succeeds';
  const kind = isAnswer ? 'answer' : 'row';
  const typed = ask(
    contentStep(
      kind,
      {
        id: `${isAnswer ? 'payload' : 'rows'}${index}`,
        target: isAnswer ? system : preparation.part,
        values,
        later: true,
        recall: (told) => translate(`editor.wizard.definition.content.${kind}.recall`, { content: told }),
        whenEmpty: translate(`editor.wizard.definition.content.${kind}.later`),
      },
      translate,
    ),
  ).trim();
  if (typed === '') return preparation;
  return isAnswer ? { ...preparation, body: typed } : { ...preparation, rows: typed };
}

function answered(answer: string, index: number, ask: (step: AskedStep) => string, translate: Translator): Preparation {
  if (answer === 'failsWith') return { kind: 'failsWith', status: Number(ask(statusStep(index, translate))) };
  return { kind: answer as 'succeeds' | 'unknownResource' | 'unavailable' };
}

function answerStep(index: number, system: string, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: `answer${index}`,
    label: translate('editor.wizard.definition.answer.label'),
    question: translate('editor.wizard.definition.answer.question', { system }),
    sections: [{ options: ANSWERS.map((answer) => ({ id: answer, label: translate(`editor.wizard.definition.answer.${answer}`), description: translate(`editor.wizard.definition.answer.${answer}.description`), tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (_told, answer) => translate('editor.wizard.definition.answer.recall', { system, answer: translate(`editor.wizard.definition.answer.${answer as (typeof ANSWERS)[number]}.recall`) }),
  };
}

function statusStep(index: number, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: `status${index}`,
    label: translate('editor.wizard.definition.status.label'),
    question: translate('editor.wizard.definition.status.question'),
    sections: [{ options: STATUSES.map((status) => ({ id: String(status), label: String(status), description: translate(`editor.wizard.definition.status.${status}`), tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.status.recall', { status: told }),
  };
}

function moreStep(index: number, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: `more${index}`,
    label: translate('editor.wizard.definition.more.label'),
    question: translate('editor.wizard.definition.more.questionGiven'),
    hint: translate('editor.wizard.definition.more.hintGiven'),
    sections: [
      {
        options: [
          { id: 'done', label: translate('editor.wizard.definition.more.done'), tags: [] },
          { id: MORE, label: translate('editor.wizard.definition.more.anotherGiven'), tags: [] },
        ],
      },
    ],
    pinned: [],
    filters: [],
    recall: (_told, answer) => (answer === MORE ? translate('editor.wizard.definition.more.recallGiven') : ''),
  };
}

/** The systems the step names first, then the others by name. */
function namedFirst(systems: readonly SystemSite[], named: ReadonlySet<string>): SystemSite[] {
  const byName = (left: SystemSite, right: SystemSite) => left.variable.localeCompare(right.variable);
  const isNamed = (system: SystemSite) => [...named].some((target) => target === system.variable || target.startsWith(`${system.variable}.`));
  return [...systems.filter(isNamed).sort(byName), ...systems.filter((system) => !isNamed(system)).sort(byName)];
}

/** The calls of an API, the tables of a database, or whole systems, as the intent reads them. */
function targetSections(intent: StateIntentId, project: EditorProject, systems: readonly SystemSite[], named: ReadonlySet<string>, translate: Translator): { label?: string; options: WizardOption[] }[] {
  const calls = () =>
    systems
      .filter((system) => system.kind === 'ExternalApi')
      .map((system) => ({ system, operations: [...new Set([...(system.operations ?? []), ...knownParts(project, system)])] }))
      .filter(({ operations }) => operations.length > 0)
      .map(({ system, operations }) => ({ label: system.variable, options: operations.map((operation) => ({ id: `${system.variable}.${operation}`, label: `${system.variable} · ${operation}`, intention: 'system' as const, tags: [] })) }));
  const tables = () =>
    systems
      .filter((system) => DATABASE_KINDS.has(system.kind))
      .flatMap((system) => insertableParts(system).map((part) => ({ id: `${system.variable}.${part}`, label: `${system.variable} · ${facetOf(part.split('.'))}`, intention: 'system' as const, tags: [] })))
      .sort((left, right) => Number(named.has(right.id)) - Number(named.has(left.id)));
  const whole = (kept: readonly SystemSite[]) =>
    kept.map((system) => ({ id: system.variable, label: system.variable, description: translateOr(translate, `editor.systemKind.${system.kind}`, system.kind), intention: 'system' as const, tags: [] }));
  if (intent === 'entity') {
    const others = whole(systems.filter((system) => system.kind !== 'ExternalApi' && !DATABASE_KINDS.has(system.kind)));
    return [
      ...calls(),
      ...(tables().length === 0 ? [] : [{ label: translate('editor.wizard.definition.target.databases'), options: tables() }]),
      ...(others.length === 0 ? [] : [{ label: translate('editor.wizard.definition.target.others'), options: others }]),
    ];
  }
  if (isApiIntent(intent)) return calls();
  if (intent === 'data') return [{ options: tables() }];
  return [{ options: whole(systems) }];
}
