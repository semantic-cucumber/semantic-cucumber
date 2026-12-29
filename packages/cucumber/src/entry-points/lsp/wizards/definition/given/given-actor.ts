import { actorsModuleOf } from '../../../../../support/module-specifier';
import path from 'node:path';
import type { MessageKey, Translator } from '../../../../../i18n';
import type { SystemSite } from '../../../../../analysis/declarations/system-sites';
import type { GivenFacet, GivenSpec, Preparation } from '../../../../../authoring/templates/definition-source';
import { inferPhrase, phrasePattern, retype, type InferredPhrase, type InferredSlot } from '../../../../../authoring/planning/phrase-inference';
import { actorTypeDeclared } from '../actor-declaration';
import { actingAsked, type Acting } from '../definition-acting';
import { LIBRARY, type DefinitionContext, type Shaped } from '../definition-context';
import { withOperation } from '../definition-files';
import { insertableParts, systemAsked, systemImports, touchingSystem } from '../definition-systems';
import type { EditorProject } from '../../../workspace/editor-project';
import { DATABASE_KINDS, type GivenIntentId } from './given-intents';
import type { WizardOption } from '../../../protocol';
import { facetOf } from '../../../workspace/touched-systems';
import { Pending, type AskedStep } from '../../wizard-walk';
import { stepPhrase } from '../step-phrase';

export type ActorFactIntent = Extract<GivenIntentId, 'actorRole' | 'actorProperty' | 'signedIn' | 'signedOut' | 'invalidCredentials'>;

const PRESENTATION = /^([A-Z][\w-]*) is an? (.+?)\s*$/;
const SCOPE_IN_CLEAR = 'clear';

/**
 * A presentation, by the definition every presentation shares; a type the project does not know declared on the way.
 * When the project already presents actors, only the type is left to declare.
 */
export function presentation(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const typeName = PRESENTATION.exec(context.stepText)?.[2];
  if (typeName === undefined) throw new Pending(blocked('presentation', translate('editor.wizard.definition.actorStep.label'), translate('editor.wizard.definition.presentation.notOne'), translate('editor.wizard.definition.presentation.notOneHint')));
  const declaresActor = project.actorTypes.includes(typeName) ? undefined : actorTypeDeclared(ask, project, typeName, translate);
  const declared = declaresActor === undefined ? {} : { declaresActor };
  if (project.declarations.some((declaration) => declaration.operation === 'ActorIs')) return { ...declared, imports: () => [] };
  return {
    spec: { keyword: 'Given', operation: 'ActorIs', pattern: '{actorName} is a(n) {actorType}', slots: [] },
    relation: {
      isRelated: withOperation('context', 'ActorIs'),
      section: translate('editor.wizard.definition.relation.presenting'),
      count: (related) => translate('editor.wizard.definition.relation.presented', { count: related }),
    },
    ...declared,
    imports: () => [
      { name: 'Given', specifier: LIBRARY },
      { name: 'Actors', specifier: actorsModuleOf(project.infra?.shape) },
    ],
  };
}

/** A fact of the actor the step names: its roles, a property, signed in or out, credentials spoiled. */
export function actorFact(intent: ActorFactIntent, ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const acting = actingAsked(ask, project, context, translate);
  const phrase = inferPhrase(acting.text, [], acting.acting);
  return { spec: actorFactSpec(intent, phrase, ask, translate), ...actingOutcome(acting), imports: () => [{ name: 'Given', specifier: LIBRARY }] };
}

/** The scope the actor is granted, as a value of the phrase or in clear, and where the application reads it. */
export function accessToScope(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const acting = actingAsked(ask, project, context, translate);
  const phrase = inferPhrase(acting.text, [], acting.acting);
  const scope = scopeAsked(ask, quotedSlots(phrase), translate);
  const typed = typeof scope === 'number' ? retype(phrase, { [scope]: 'scope' }) : phrase;
  const access = grantedAccess(ask, project, acting.acting.typeName, translate);
  const spec: GivenSpec = {
    keyword: 'Given',
    operation: 'ActorHasAccessToScope',
    pattern: phrasePattern(typed),
    slots: typed.slots,
    ...(typeof scope === 'string' ? { scopeLabel: scope } : {}),
    ...(access === undefined ? {} : { access }),
  };
  const system = access === undefined ? undefined : project.systems.find((candidate) => candidate.variable === access.expression.split('.')[0]);
  return {
    spec,
    ...(system === undefined ? {} : { relation: touchingSystem(project, system, translate) }),
    ...actingOutcome(acting),
    imports: (file, source) => [{ name: 'Given', specifier: LIBRARY }, ...systemImports(system === undefined ? [] : [system], file, source)],
  };
}

/** A value of the phrase placed in a system, in the scope the phrase or the author names. */
export function resourceInScope(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, translate: Translator): Shaped {
  const phrase = stepPhrase(project, context);
  const strings = quotedSlots(phrase);
  const system = systemAsked(ask, project, 'context', () => true, 1, translate);
  if (strings.length === 0) throw new Pending(blocked('resource', translate('editor.wizard.definition.resource.label'), translate('editor.wizard.definition.resource.none'), translate('editor.wizard.definition.resource.noneHint')));
  const resource = Number(ask(slotStep('resource', translate('editor.wizard.definition.resource.label'), translate('editor.wizard.definition.resource.question'), strings)));
  const scope = scopeAsked(ask, strings.filter((candidate) => candidate.index !== resource), translate);
  const typed = retype(phrase, { [resource]: 'resource', ...(typeof scope === 'number' ? { [scope]: 'scope' } : {}) });
  return {
    spec: {
      keyword: 'Given',
      operation: 'ResourceInScope',
      pattern: phrasePattern(typed),
      slots: typed.slots,
      target: { expression: system.variable, parameter: system.variable, isOperation: false },
      ...(typeof scope === 'string' ? { scopeLabel: scope } : {}),
    },
    relation: touchingSystem(project, system, translate),
    imports: (file, source) => [{ name: 'Given', specifier: LIBRARY }, ...systemImports([system], file, source)],
  };
}

/** The roles typed, separated by commas. */
export function rolesIn(text: string): string[] {
  return text
    .split(',')
    .map((role) => role.trim())
    .filter(Boolean);
}

function actorFactSpec(intent: ActorFactIntent, phrase: InferredPhrase, ask: (step: AskedStep) => string, translate: Translator): GivenSpec {
  const base = { keyword: 'Given', pattern: phrasePattern(phrase), slots: phrase.slots } as const;
  const text = (id: string, placeholder: string) =>
    ask({
      kind: 'text',
      id,
      label: translate(`editor.wizard.definition.${id}.label` as MessageKey),
      question: translate(`editor.wizard.definition.${id}.question` as MessageKey),
      hint: translate(`editor.wizard.definition.${id}.hint` as MessageKey),
      value: '',
      placeholder,
      chips: [],
      multiline: false,
      recall: (told) => translate(`editor.wizard.definition.${id}.recall` as MessageKey, { value: told.trim() }),
    }).trim();
  switch (intent) {
    case 'actorRole':
      return { ...base, operation: 'ActorHasRoles', roles: rolesIn(text('roles', 'refund, read-orders')) };
    case 'actorProperty':
      return { ...base, operation: 'ActorProperty', propertyName: text('propertyName', 'unknown to the CRM') };
    case 'signedIn':
      return { ...base, operation: 'ActorSignedIn' };
    case 'signedOut':
      return { ...base, operation: 'ActorSignedOut' };
    case 'invalidCredentials':
      return { ...base, operation: 'ActorHasInvalidCredentials', motif: text('motif', 'expired session') };
  }
}

/** The library records the scope granted by itself: the callback only makes the application agree, wherever it reads it. */
function grantedAccess(ask: (step: AskedStep) => string, project: EditorProject, actorType: string, translate: Translator): GivenFacet | undefined {
  const systems = [...project.systems].sort((left, right) => left.variable.localeCompare(right.variable));
  const targets = systems.flatMap(accessTargets);
  // A system offered with no part of one to name would end the walk on a list nothing answers.
  const places = targets.length === 0 ? (['credentials', 'identity'] as const) : (['system', 'credentials', 'identity'] as const);
  const where = ask({
    kind: 'choice',
    id: 'access',
    label: translate('editor.wizard.definition.access.label'),
    question: translate('editor.wizard.definition.access.question'),
    sections: [
      {
        options: places.map((id) => ({
          id,
          label: translate(`editor.wizard.definition.access.${id}`),
          description: translate(`editor.wizard.definition.access.${id}.description`),
          tags: [],
        })),
      },
    ],
    pinned: [],
    filters: [],
    recall: (told) => told,
  });
  if (where === 'credentials') return undefined;
  if (where === 'identity') {
    const className = project.classOfType(actorType);
    const site = className === undefined ? undefined : project.classSite(className);
    const place = site === undefined ? translate('editor.wizard.definition.access.classOf', { type: actorType }) : `${className} (${path.relative(project.displayRoot, site.file)})`;
    throw new Pending(blocked('identity', translate('editor.wizard.definition.access.identityLabel'), translate('editor.wizard.definition.access.identityNeeded'), translate('editor.wizard.definition.access.identityHint', { place })));
  }
  const target = ask({
    kind: 'choice',
    id: 'accessTarget',
    label: translate('editor.wizard.definition.target.label'),
    question: translate('editor.wizard.definition.access.targetQuestion'),
    sections: [{ options: targets }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.access.recall', { target: told }),
  });
  return accessFacet(target, project.systems);
}

function accessTargets(system: SystemSite): { id: string; label: string; intention: 'system'; tags: string[] }[] {
  const option = (id: string, label: string) => ({ id, label, intention: 'system' as const, tags: [] });
  if (system.kind === 'ExternalApi') return (system.operations ?? []).map((operation) => option(`${system.variable}.${operation}`, `${system.variable} · ${operation}`));
  if (DATABASE_KINDS.has(system.kind)) return insertableParts(system).map((part) => option(`${system.variable}.${part}`, `${system.variable} · ${facetOf(part.split('.'))}`));
  return [option(system.variable, system.variable)];
}

function accessFacet(target: string, systems: readonly SystemSite[]): GivenFacet {
  const [name = target, ...rest] = target.split('.');
  const kind = systems.find((system) => system.variable === name)?.kind ?? '';
  const preparation: Preparation = kind === 'ExternalApi' ? { kind: 'succeeds' } : DATABASE_KINDS.has(kind) ? { kind: 'insert', part: rest.join('.') } : { kind: 'written' };
  // In a callback no system is handed over: a stub is reached by its full expression.
  return { expression: target, parameter: kind === 'ExternalApi' ? target : name, preparation };
}

/** A value of the phrase, or a label named in clear: `number` for the slot, `string` for the label. */
function scopeAsked(ask: (step: AskedStep) => string, candidates: readonly { slot: InferredSlot; index: number }[], translate: Translator): number | string {
  const answer = ask(
    slotStep('scope', translate('editor.wizard.definition.scope.label'), translate('editor.wizard.definition.scope.question'), candidates, [
      { id: SCOPE_IN_CLEAR, label: translate('editor.wizard.definition.scope.inClear'), tags: [] },
    ]),
  );
  if (answer !== SCOPE_IN_CLEAR) return Number(answer);
  return ask({
    kind: 'text',
    id: 'scopeLabel',
    label: translate('editor.wizard.definition.scopeLabel.label'),
    question: translate('editor.wizard.definition.scopeLabel.question'),
    hint: translate('editor.wizard.definition.scopeLabel.hint'),
    value: '',
    placeholder: "the customer's orders",
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.scopeLabel.recall', { scope: told.trim() }),
  }).trim();
}

function slotStep(id: string, label: string, question: string, candidates: readonly { slot: InferredSlot; index: number }[], pinned: WizardOption[] = []): AskedStep {
  return {
    kind: 'choice',
    id,
    label,
    question,
    sections: [{ options: candidates.map(({ slot, index }) => ({ id: String(index), label: `"${slot.value}"`, description: slot.name, tags: [] })) }],
    pinned,
    filters: [],
    recall: (told) => `${label}: ${told}`,
  };
}

function quotedSlots(phrase: InferredPhrase): { slot: InferredSlot; index: number }[] {
  return phrase.slots.map((slot, index) => ({ slot, index })).filter(({ slot }) => slot.type === 'string');
}

function actingOutcome(acting: Acting): Pick<Shaped, 'rewrittenStep' | 'introduces' | 'declaresActor'> {
  return {
    ...(acting.rewrittenStep === undefined ? {} : { rewrittenStep: acting.rewrittenStep }),
    ...(acting.introduces === undefined ? {} : { introduces: acting.introduces }),
    ...(acting.declaresActor === undefined ? {} : { declaresActor: acting.declaresActor }),
  };
}

function blocked(id: string, label: string, question: string, hint: string): AskedStep {
  return { kind: 'blocked', id, label, question, hint };
}
