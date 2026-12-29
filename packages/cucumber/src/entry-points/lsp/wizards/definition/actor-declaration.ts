import path from 'node:path';
import type { Translator } from '../../../../i18n';
import { pascalCase } from '../../../../authoring/planning/naming';
import { actorKey, declarationFile } from '../../../../authoring/planning/plan';
import { registerInInit } from '../../../../authoring/source/registration';
import { actorSource } from '../../../../authoring/templates/templates';
import { plannedSemanticTypes } from '../../../cli/generate/detection/semantic-types';
import { actorKindsOf, type ActorKind } from '../../../../authoring/planning/request';
import { actorsModuleOf } from '../../../../support/module-specifier';
import type { EditorProject } from '../../workspace/editor-project';
import { uriOf } from '../../workspace/locations';
import { Pending, type AskedStep } from '../wizard-walk';
import type { FileWritten } from '../../workspace/workspace-edits';

// `Actors.Anonymous` cannot be extended — its constructor throws —: it is declared in place, with no class of its own.
const ANONYMOUS = 'Actors.Anonymous';

/** A type of actor declared on the way: what it writes, and how the walk shows it. */
export interface ActorTypeDraft {
  readonly typeName: string;
  readonly files: readonly FileWritten[];
  readonly preview: { readonly title: string; readonly file: string; readonly code: string };
}

/**
 * A type the project does not know yet: its nature asked, its class written among the actors as `generate use-case`
 * writes one, registered in `initSemantics`; an anonymous one declared in place.
 */
export function actorTypeDeclared(ask: (step: AskedStep) => string, project: EditorProject, typeName: string, translate: Translator): ActorTypeDraft {
  // Asked of nothing before: a nature answered would be lost, the type having nowhere to be registered.
  const initFile = project.infra?.initFile ?? project.actorRosterSites()[0]?.file;
  if (initFile === undefined) {
    throw new Pending({ kind: 'blocked', id: 'nature', label: translate('editor.wizard.definition.nature.label'), question: translate('editor.wizard.definition.nature.noRoster'), hint: translate('editor.wizard.definition.nature.noRosterHint') });
  }
  const infra = project.infra?.shape ?? 'back';
  const nature = ask({
    kind: 'choice',
    id: 'nature',
    label: translate('editor.wizard.definition.nature.label'),
    question: translate('editor.wizard.definition.nature.question', { type: typeName }),
    hint: translate(project.infra?.shape === undefined ? 'editor.wizard.definition.nature.hintUnreadInfra' : 'editor.wizard.definition.nature.hint'),
    sections: [{ options: actorKindsOf(infra).map((candidate) => ({ id: candidate, label: candidate, description: translate(`editor.wizard.definition.nature.${candidate}`), tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.definition.nature.recall', { type: typeName, nature: told }),
  }) as ActorKind;
  const display = (file: string) => path.relative(project.displayRoot, file);
  const initSource = project.textOf(initFile);
  const entry = `${actorKey(typeName)}: ${nature === 'Anonymous' ? ANONYMOUS : pascalCase(typeName)}`;
  if (nature === 'Anonymous') {
    const registered = registerInInit(initSource, initFile, { property: 'actors', entry, importName: 'Actors', file: initFile, specifier: actorsModuleOf(infra) }) ?? initSource;
    return {
      typeName,
      files: [{ uri: uriOf(initFile), before: initSource, after: registered, why: translate('editor.wizard.files.actorInPlace', { type: typeName }) }, ...typesFollowing(initFile, registered, typeName, translate)],
      preview: { title: translate('editor.wizard.preview.actor'), file: display(initFile), code: entry },
    };
  }
  const classFile = declarationFile({ kind: 'actor', name: typeName, actorKind: nature, infra }, path.dirname(initFile));
  const className = pascalCase(typeName);
  const source = actorSource(typeName, nature, infra);
  const registered = registerInInit(initSource, initFile, { property: 'actors', entry, importName: className, file: classFile }) ?? initSource;
  return {
    typeName,
    files: [
      { uri: uriOf(classFile), after: source, why: translate('editor.wizard.files.actorClass', { type: typeName, className }) },
      { uri: uriOf(initFile), before: initSource, after: registered, why: translate('editor.wizard.files.actorRegistered', { type: typeName }) },
      ...typesFollowing(initFile, registered, typeName, translate),
    ],
    preview: { title: translate('editor.wizard.preview.actor'), file: display(classFile), code: source },
  };
}

// Refreshed by run and check only, the generated file would leave the {type} just written unknown to the editor until then.
function typesFollowing(initFile: string, registered: string, typeName: string, translate: Translator): FileWritten[] {
  const planned = plannedSemanticTypes(initFile, registered);
  if (planned === undefined) return [];
  return [{ uri: uriOf(planned.file), ...(planned.before === undefined ? {} : { before: planned.before }), after: planned.after, why: translate('editor.wizard.files.actorTyped', { type: typeName }) }];
}
