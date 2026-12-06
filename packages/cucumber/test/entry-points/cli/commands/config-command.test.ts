import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runConfig } from '../../../../src/entry-points/cli/commands/config-command';
import { UserSettingsFile } from '../../../../src/configuration/user/user-settings';

let home: string;
let settings: UserSettingsFile;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-config-'));
  settings = new UserSettingsFile(path.join(home, 'config.json'));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function play(argv: string[], env: NodeJS.ProcessEnv = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runConfig(argv, { out: (line) => out.push(line), err: (line) => err.push(line) }, { settings, env, translate: createTranslator(CATALOGS.en, 'en') });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('semantic-cucumber config', () => {
  it('shows each setting with where its value comes from, and the file', () => {
    const { code, out } = play([]);

    expect(code).toBe(0);
    expect(out).toContain("locale  — (the project's locale, else en)");
    expect(out).toContain('port    4242 (default)');
    expect(out).toContain(settings.file);
  });

  it('writes a setting, and shows it taken from the file', () => {
    expect(play(['locale', 'fr']).out).toBe(`locale = fr, written to ${settings.file}`);
    expect(play([]).out).toContain('locale  fr');
  });

  it('says when the variable outweighs the file', () => {
    play(['locale', 'fr']);

    expect(play([], { SEMANTIC_CUCUMBER_LOCALE: 'en' }).out).toContain('locale  en (from SEMANTIC_CUCUMBER_LOCALE, which outweighs the file)');
  });

  it('removes a setting with --unset', () => {
    play(['port', '4300']);

    expect(play(['port', '--unset']).code).toBe(0);
    expect(play([]).out).toContain('port    4242 (default)');
  });

  it('refuses an unknown setting and an invalid value, naming what is accepted', () => {
    expect(play(['theme', 'dark']).err).toBe('Unknown setting theme; the settings are: locale, port.');
    expect(play(['locale', 'de']).err).toBe('Unsupported locale "de". The supported locales are en, fr.');
    expect(play(['port', '80']).code).toBe(1);
    expect(play(['locale']).err).toContain('Usage: semantic-cucumber config');
  });
});
