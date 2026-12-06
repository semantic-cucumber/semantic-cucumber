import path from 'node:path';
import type { MessageKey, Translator } from '../../../i18n';
import { addedValue, renamedValue } from '../../../authoring/source/definition-values';
import { KEYWORD_OF } from '../../../vocabulary/steps/narrative-role';
import type { EditorProject } from '../workspace/editor-project';
import { positionAt } from '../workspace/locations';
import { filesShown, workspaceEdit } from '../workspace/workspace-edits';
import { walkUntilPending, type AskedStep, type Wizard } from './wizard-walk';
import { readsEveryStep, writtenAt, type PhrasePlace } from './phrase-place';

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** The types a value of a step is commonly given; a choice or a library type with its own operation is left out. */
const COMMON_TYPES: Readonly<Record<string, MessageKey>> = {
  string: 'editor.wizard.value.type.string',
  text: 'editor.wizard.value.type.text',
  word: 'editor.wizard.value.type.word',
  int: 'editor.wizard.value.type.int',
  float: 'editor.wizard.value.type.float',
  instant: 'editor.wizard.value.type.instant',
  duration: 'editor.wizard.value.type.duration',
  actor: 'editor.wizard.value.type.actor',
};

/** A value of the phrase, or a piece made one, named after what it means, then given a type that reads every step. */
export function valueWizard(project: EditorProject, place: PhrasePlace, uri: string, text: string, translate: Translator): Wizard {
  const { declaration, definition, value } = place;
  const written = writtenAt(project, place, text);
  const others = new Set(definition.values.filter((other) => !place.merged.includes(other)).map((other) => other.name));
  const rewritten = (chosen: { name: string; type: string }) => (value === undefined ? addedValue(text, definition, place.piece, chosen) : renamedValue(text, definition, value, chosen));
  return {
    title: translate('editor.wizard.value.title'),
    subject: `${KEYWORD_OF[declaration.role]} ${declaration.source}`,
    check: (step, typed) => (step === 'name' ? nameCheck(typed.trim(), others, translate) : { ok: true }),
    walk: (answers) => {
      let chosen = { name: value?.name ?? 'value', type: value?.type ?? 'string' };
      const walk = walkUntilPending(answers, (ask) => {
        chosen = { ...chosen, name: ask(nameStep(written[0], translate)).trim() };
        const types = candidateTypes(project).filter((type) => readsEveryStep(project, declaration, rewritten({ name: chosen.name, type })));
        chosen = { ...chosen, type: ask(typeStep(chosen.name, types, value?.type, translate)) };
        const after = rewritten(chosen);
        const why = translate('editor.wizard.files.value', { name: chosen.name, written: written[0] ?? chosen.name });
        const files = [{ uri, before: text, after, why }];
        const landing = positionAt(after, place.piece.start);
        return { files: filesShown(project.displayRoot, files), result: { edit: workspaceEdit(files), reveal: { uri, range: { start: landing, end: landing } } } };
      });
      const after = rewritten(chosen);
      const code = after.slice(definition.start, definition.end + after.length - text.length).trimEnd();
      return { ...walk, preview: { title: translate('editor.wizard.preview.definition'), file: path.relative(project.displayRoot, path.join(project.root, declaration.file)), code } };
    },
  };
}

/** The types a value may take, before the steps say which of them read it. */
function candidateTypes(project: EditorProject): string[] {
  const common = Object.keys(COMMON_TYPES).filter((type) => type !== 'actor' || project.actorTypes.length > 0);
  return [...common, ...project.analysis.editor.parameterTypes.map((type) => type.name)];
}

function nameStep(written: string | undefined, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: 'name',
    label: translate('editor.wizard.value.name.label'),
    question: written === undefined ? translate('editor.wizard.value.name.questionUnplayed') : translate('editor.wizard.value.name.question', { written }),
    hint: translate('editor.wizard.value.name.hint'),
    value: '',
    placeholder: translate('editor.wizard.value.name.placeholder'),
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.value.name.recall', { name: told.trim() }),
  };
}

function typeStep(name: string, types: readonly string[], current: string | undefined, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: 'type',
    label: translate('editor.wizard.value.type.label'),
    question: translate('editor.wizard.value.type.question', { name }),
    sections: [{ options: types.map((type) => ({ id: type, label: type, description: typeDescription(type, translate), tags: [], ...(type === current ? { suggested: true as const } : {}) })) }],
    pinned: [],
    filters: [],
    recall: (told) => translate('editor.wizard.value.type.recall', { type: told }),
  };
}

function typeDescription(type: string, translate: Translator): string {
  return translate(COMMON_TYPES[type] ?? 'editor.wizard.value.type.declared');
}

export function nameCheck(name: string, others: ReadonlySet<string>, translate: Translator): { ok: boolean; message?: string } {
  if (!IDENTIFIER.test(name)) return { ok: false, message: translate('editor.wizard.value.name.invalid') };
  if (others.has(name)) return { ok: false, message: translate('editor.wizard.value.name.taken', { name }) };
  return { ok: true };
}
