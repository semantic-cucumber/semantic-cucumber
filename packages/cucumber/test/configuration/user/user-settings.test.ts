import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UserSettingsFile } from '../../../src/configuration/user/user-settings';

let home: string;
let settings: UserSettingsFile;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-settings-'));
  settings = new UserSettingsFile(path.join(home, 'conf', 'config.json'));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

describe('the user settings file', () => {
  it('reads as no setting when absent', () => {
    expect(settings.read()).toEqual({ settings: {}, problems: [] });
  });

  it('writes a validated setting, creating its folder, and reads it back', () => {
    expect(settings.write('locale', 'fr')).toBeUndefined();
    expect(settings.write('port', '4300')).toBeUndefined();

    expect(settings.read().settings).toEqual({ locale: 'fr', port: 4300 });
  });

  it('removes a setting, keeping the others', () => {
    settings.write('locale', 'fr');
    settings.write('port', '4300');
    settings.write('locale', undefined);

    expect(settings.read().settings).toEqual({ port: 4300 });
  });

  it('refuses an unknown setting or an invalid value, the file untouched', () => {
    expect(settings.write('theme', 'dark')).toEqual({ kind: 'unknownKey', key: 'theme' });
    expect(settings.write('locale', 'de')).toEqual({ kind: 'invalidLocale', value: 'de' });
    expect(settings.write('port', '80')).toEqual({ kind: 'invalidPort', value: '80' });
    expect(settings.write('port', 'abc')).toEqual({ kind: 'invalidPort', value: 'abc' });
    expect(fs.existsSync(settings.file)).toBe(false);
  });

  it('takes what it can of a hand-edited file, and says what it left out', () => {
    fs.mkdirSync(path.dirname(settings.file), { recursive: true });
    fs.writeFileSync(settings.file, JSON.stringify({ locale: 'fr', port: 70000, colour: 'green' }));

    expect(settings.read()).toEqual({
      settings: { locale: 'fr' },
      problems: [
        { kind: 'invalidPort', value: '70000' },
        { kind: 'unknownKey', key: 'colour' },
      ],
    });
  });

  it('keeps a setting, or a value, it does not know when it writes another: a later version wrote it', () => {
    fs.mkdirSync(path.dirname(settings.file), { recursive: true });
    fs.writeFileSync(settings.file, JSON.stringify({ theme: { dark: true }, locale: 'en', port: 80 }));

    expect(settings.write('locale', 'fr')).toBeUndefined();

    expect(JSON.parse(fs.readFileSync(settings.file, 'utf8'))).toEqual({ theme: { dark: true }, locale: 'fr', port: 80 });
  });

  it('writes nothing over a file it cannot read, and says why', () => {
    fs.mkdirSync(path.dirname(settings.file), { recursive: true });
    fs.writeFileSync(settings.file, '{ locale: fr');

    expect(settings.write('port', '4300')?.kind).toBe('unreadable');
    expect(fs.readFileSync(settings.file, 'utf8')).toBe('{ locale: fr');
  });

  it('reads an unreadable file as no setting, and says why', () => {
    fs.mkdirSync(path.dirname(settings.file), { recursive: true });
    fs.writeFileSync(settings.file, '{ locale: fr');

    const reading = settings.read();
    expect(reading.settings).toEqual({});
    expect(reading.problems[0]?.kind).toBe('unreadable');
  });
});

describe('the port of the served report', () => {
  it('is --port, else the setting, else 4242, an invalid --port refused', async () => {
    const { servedPort } = await import('../../../src/configuration/user/user-settings');

    expect(servedPort('4300', { port: 5000 })).toBe(4300);
    expect(servedPort(undefined, { port: 5000 })).toBe(5000);
    expect(servedPort(undefined, {})).toBe(4242);
    expect(servedPort('80', {})).toEqual({ kind: 'invalidPort', value: '80' });
  });
});
