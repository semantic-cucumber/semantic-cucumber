import type { MessageKey, Translator } from '../../../../i18n';
import type { SystemSite } from '../../../../analysis/declarations/system-sites';
import type { GivenSpec, ThenSpec } from '../../../../authoring/templates/definition-source';
import { camelCase, systemNameOf } from '../../../../authoring/planning/naming';
import { withOperationAdded } from '../../../../authoring/source/operation-insertion';
import { phrasePattern } from '../../../../authoring/planning/phrase-inference';
import { declarationFile } from '../../../../authoring/planning/plan';
import { specifierFrom } from '../../../../authoring/source/registration';
import { systemSource, type DeclaredOperation } from '../../../../authoring/templates/templates';
import { LIBRARY, type DefinitionContext, type ObservedCall, type Shaped } from './definition-context';
import { touchingSystem } from './definition-systems';
import type { EditorProject } from '../../workspace/editor-project';
import { uriOf } from '../../workspace/locations';
import { NEW_SYSTEM, newSystemOption, semanticsDirOf, type SystemDeclared } from './systems/system-declaration';
import type { AskedStep } from '../wizard-walk';
import { stepPhrase } from './step-phrase';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const API = 'observedApi';
const API_NAME = 'observedApiName';
const DESCRIPTION = 'observedDescription';
const OPERATION = 'observedOperation';

/**
 * A step made of a call a run observed: the method, the route and whether it only reads are known, so only
 * the external API, the operation described in a sentence and its name are asked. A Then checks the call was made,
 * a Given sets up what its mock answers.
 */
export function observedCallShaped(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, call: ObservedCall, translate: Translator): Shaped {
  const phrase = stepPhrase(project, context);
  const base = { pattern: phrasePattern(phrase), slots: phrase.slots };
  const declared = callDeclared(ask, project, { ...call, reads: call.reads || context.keyword === 'Given' }, translate);
  const operation = declared.target.split('.').at(-1)!;
  const spec: ThenSpec | GivenSpec =
    context.keyword === 'Given'
      ? { ...base, keyword: 'Given', operation: 'State', facets: [{ expression: declared.target, parameter: operation, preparation: { kind: 'succeeds' } }] }
      : { ...base, keyword: 'Then', operation: 'requested', target: { expression: declared.target, parameter: operation, isOperation: false } };
  const existing = project.systems.find((system) => system.variable === declared.variable);
  return {
    spec,
    ...(existing === undefined ? {} : { relation: touchingSystem(project, existing, translate) }),
    declaresSystems: [declared],
    imports: (file, source) => [
      { name: context.keyword === 'Given' ? 'Given' : 'Then', specifier: LIBRARY },
      { name: declared.variable, specifier: specifierFrom(file, declared.file, source) },
    ],
  };
}

/** What is typed for the call: a name the code can use, free in the project for a new API; a sentence. */
export function observedCallCheck(project: EditorProject, step: string, value: string, translate: Translator): { ok: boolean; message?: string } | undefined {
  const typed = value.trim();
  if (step === API_NAME) {
    if (!IDENTIFIER.test(typed)) return { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.invalid') };
    const taken = project.systems.some((system) => system.variable === typed);
    return taken ? { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.taken', { name: typed }) } : { ok: true };
  }
  if (step === DESCRIPTION) return typed === '' ? { ok: false, message: translate('editor.wizard.definition.observedCall.description.empty') } : { ok: true };
  if (step === OPERATION) return IDENTIFIER.test(typed) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.newSystem.operationName.invalid') };
  return undefined;
}

function callDeclared(ask: (step: AskedStep) => string, project: EditorProject, call: ObservedCall, translate: Translator): SystemDeclared {
  const route = `${call.method} ${call.path}`;
  const apis = project.systems.filter((system) => system.kind === 'ExternalAPI');
  const chosen = apis.length === 0 ? NEW_SYSTEM : ask(apiStep(apis, route, translate));
  const existing = apis.find((system) => system.variable === chosen);
  const variable = existing?.variable ?? ask(textStep(API_NAME, 'payments', '', translate, { route })).trim();
  const description = ask(textStep(DESCRIPTION, 'Refund the order', '', translate, { route })).trim();
  const name = ask(textStep(OPERATION, camelCase(call.operation ?? 'operation'), camelCase(description), translate, { route })).trim();
  const operation: DeclaredOperation = { name, method: call.method, path: call.path, reads: call.reads, description };
  return existing === undefined ? declaredNew(project, variable, operation, translate) : declaredIn(project, existing, operation, translate);
}

function declaredNew(project: EditorProject, variable: string, operation: DeclaredOperation, translate: Translator): SystemDeclared {
  const file = declarationFile({ kind: 'system', name: variable, family: 'ExternalAPI', withBehaviour: false }, semanticsDirOf(project));
  return {
    target: `${variable}.${operation.name}`,
    variable,
    kind: 'ExternalAPI',
    file,
    files: [{ uri: uriOf(file), after: systemSource(systemNameOf(variable), 'ExternalAPI', false, '  ', operation), why: translate('editor.wizard.files.system', { noun: translate('editor.wizard.definition.newSystem.kindNoun.ExternalAPI'), variable }) }],
  };
}

function declaredIn(project: EditorProject, system: SystemSite, operation: DeclaredOperation, translate: Translator): SystemDeclared {
  const before = project.textOf(system.file);
  const after = withOperationAdded(before, system.variable, operation) ?? before;
  return {
    target: `${system.variable}.${operation.name}`,
    variable: system.variable,
    kind: 'ExternalAPI',
    file: system.file,
    files: after === before ? [] : [{ uri: uriOf(system.file), before, after, why: translate('editor.wizard.files.operationAdded', { operation: operation.name, system: system.variable }) }],
  };
}

function apiStep(apis: readonly SystemSite[], route: string, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: API,
    label: translate('editor.wizard.definition.observedCall.api.label'),
    question: translate('editor.wizard.definition.observedCall.api.question', { route }),
    sections: [{ options: apis.map((api) => ({ id: api.variable, label: api.variable, description: api.canonicalName ?? '', intention: 'system' as const, tags: [] })) }],
    pinned: [newSystemOption(translate)],
    filters: [],
    recall: (told, answer) => (answer === NEW_SYSTEM ? '' : translate('editor.wizard.definition.observedCall.api.recall', { api: told, route })),
  };
}

function textStep(id: typeof API_NAME | typeof DESCRIPTION | typeof OPERATION, example: string, value: string, translate: Translator, values: { readonly route: string }): AskedStep {
  const key = { [API_NAME]: 'apiName', [DESCRIPTION]: 'description', [OPERATION]: 'operation' }[id];
  return {
    kind: 'text',
    id,
    label: translate(`editor.wizard.definition.observedCall.${key}.label` as MessageKey),
    question: translate(`editor.wizard.definition.observedCall.${key}.question` as MessageKey, values),
    hint: translate(`editor.wizard.definition.observedCall.${key}.hint` as MessageKey, values),
    example,
    value,
    chips: [],
    multiline: false,
    recall: (told) => translate(`editor.wizard.definition.observedCall.${key}.recall` as MessageKey, { told: told.trim(), ...values }),
  };
}
