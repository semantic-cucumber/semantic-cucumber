import path from 'node:path';
import { camelCase, kebabCase } from '../../../../../authoring/planning/naming';
import { browserStorageSource, carriedKey, type StorageArea } from '../../../../../authoring/templates/templates';
import type { Translator } from '../../../../../i18n';
import { uriOf } from '../../../workspace/locations';
import { sketching, type AskedStep } from '../../wizard-walk';
import type { Declaring, SystemDeclared } from './system-declaration';

const AREAS: readonly StorageArea[] = ['local', 'session', 'cookies'];
const AREA_NAMES: Readonly<Record<StorageArea, string>> = { local: 'localStorage', session: 'sessionStorage', cookies: 'cookies' };

/** A storage of the browser declared on the way, with where it keeps the value and the key the check reads: no more. */
export function browserStorageDeclared(typedName: string, declaring: Declaring): SystemDeclared {
  const { ask, translate } = declaring;
  const name = kebabCase(typedName);
  const variable = camelCase(name);
  const file = path.join(declaring.semanticsDir, 'systems', `${name}.ts`);
  const showing = (area: StorageArea, storageKey: string) => sketching(ask, () => ({ preview: { title: translate('editor.wizard.preview.system'), file: declaring.display(file), code: browserStorageSource(name, area, storageKey, '  ') } }));
  const area = showing('local', '…')(areaStep(declaring)) as StorageArea;
  const storageKey = showing(area, '…')(declaring.text(3, 'storageKey', 'cart', { recall: (told) => translate('editor.wizard.definition.newSystem.storageKey.recall', { name: told.trim() }) })).trim();
  return {
    target: `${variable}.keys.${carriedKey(storageKey)}`,
    variable,
    kind: 'BrowserStorage',
    file,
    files: [{ uri: uriOf(file), after: browserStorageSource(name, area, storageKey, '  '), why: translate('editor.wizard.files.system', { noun: translate('editor.wizard.definition.newSystem.kindNoun.BrowserStorage'), variable }) }],
  };
}

function areaStep({ index, group, translate }: Declaring): AskedStep {
  return {
    kind: 'choice',
    id: `area${index}`,
    label: translate('editor.wizard.definition.newSystem.area.label'),
    question: translate('editor.wizard.definition.newSystem.area.question'),
    hint: translate('editor.wizard.definition.newSystem.area.hint'),
    sections: [{ options: AREAS.map((area) => ({ id: area, label: AREA_NAMES[area], description: translate(`editor.wizard.definition.newSystem.area.${area}`), tags: [] })) }],
    pinned: [],
    filters: [],
    group: group(2),
    recall: (_told, answer) => translate('editor.wizard.definition.newSystem.area.recall', { area: AREA_NAMES[answer as StorageArea] }),
  };
}

/** A key is named in the code by a name drawn from it: one must come out. */
export function storageKeyCheck(step: string, typed: string, translate: Translator): { ok: boolean; message?: string } | undefined {
  if (!/^storageKey\d+$/.test(step)) return undefined;
  return /^[A-Za-z_$][\w$]*$/.test(camelCase(typed)) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.newSystem.storageKey.invalid') };
}
