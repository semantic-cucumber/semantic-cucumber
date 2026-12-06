import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REDACTED, declareSecretNames, withoutSecrets } from '@semantic-cucumber/system/internal';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { describeSecretNameProblems, useDeclaredSecretNames } from '../../../src/configuration/project/secret-names';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');

function projectDeclaring(secrets: unknown): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-names-'));
  fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify(secrets === undefined ? {} : { secrets }));
  return folder;
}

afterEach(() => declareSecretNames({}));

describe('what is said of the secrets a project declares and the run cannot use', () => {
  it('says nothing when they can be used', () => {
    expect(describeSecretNameProblems([], en)).toEqual([]);
  });

  it('counts them, then says what is wrong with each and what to write', () => {
    expect(describeSecretNameProblems([{ kind: 'notNames', list: 'mask' }, { kind: 'inBothLists', name: 'searchToken' }], en)).toEqual([
      '✖ 2 declarations of secrets in semantic-cucumber.json cannot be used, so the run would not know what to mask.',
      '    secrets.mask is not a list of names. Write it ["name", …].',
      '    secrets names "searchToken" under mask and under show. Keep it under one of them.',
    ]);
  });

  it('says of a declaration that is not two lists, and of a key it does not read, what to write', () => {
    expect(describeSecretNameProblems([{ kind: 'notLists' }, { kind: 'unreadKey', key: 'masks' }], en).slice(1)).toEqual([
      '    secrets is not written { "mask": ["name", …], "show": ["name", …] }.',
      '    secrets.masks is not read. The lists are named mask and show.',
    ]);
  });

  it('says it in the language of the project', () => {
    expect(describeSecretNameProblems([{ kind: 'inBothLists', name: 'searchToken' }], fr)).toEqual([
      '✖ 1 déclaration de secrets de semantic-cucumber.json est inutilisable, et le run ne saurait pas quoi masquer.',
      '    secrets nomme « searchToken » sous mask et sous show. Gardez-le sous l\'un des deux.',
    ]);
  });
});

describe('the secrets semantic-cucumber.json declares', () => {
  it('take effect in the process that read them', () => {
    useDeclaredSecretNames(projectDeclaring({ mask: ['exchangeCode'], show: ['searchToken'] }));

    expect(withoutSecrets({ exchangeCode: 'c-1', searchToken: 'page-2' })).toEqual({ exchangeCode: REDACTED, searchToken: 'page-2' });
  });

  it('leave the rule alone when the project declares none, or has no such file', () => {
    useDeclaredSecretNames(projectDeclaring(undefined));
    useDeclaredSecretNames(fs.mkdtempSync(path.join(os.tmpdir(), 'no-settings-')));

    expect(withoutSecrets({ searchToken: 'page-2' })).toEqual({ searchToken: REDACTED });
  });

  it('stop the run, in English, on names it cannot use', () => {
    expect(() => useDeclaredSecretNames(projectDeclaring({ mask: ['searchToken'], show: ['search-token'] }))).toThrow(
      '✖ 1 declaration of secrets in semantic-cucumber.json cannot be used, so the run would not know what to mask.\n    secrets names "searchToken" under mask and under show. Keep it under one of them.',
    );
  });
});
