import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectLocale, projectTranslator, usableRunConfig } from '../../../src/configuration/project/run-config';

describe('projectLocale', () => {
  let project: string;
  beforeEach(() => { project = fs.mkdtempSync(path.join(os.tmpdir(), 'run-config-')); });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  const declare = (config: object): void => fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify(config));

  it('is English without file or variable, whatever the system language', () => {
    expect(projectLocale(project, { LANG: 'fr_FR.UTF-8' })).toBe('en');
  });

  it('reads the language the project declares', () => {
    declare({ locale: 'fr' });
    expect(projectLocale(project, {})).toBe('fr');
  });

  it('prefers the environment variable, a momentary override, to the project', () => {
    declare({ locale: 'en' });
    expect(projectLocale(project, { SEMANTIC_CUCUMBER_LOCALE: 'fr' })).toBe('fr');
  });

  it('prefers the language the user set to the project default', () => {
    declare({ locale: 'en' });
    expect(projectLocale(project, {}, 'fr')).toBe('fr');
  });

  it('takes the environment variable when the project says nothing', () => {
    declare({ root: '.' });
    expect(projectLocale(project, { SEMANTIC_CUCUMBER_LOCALE: 'fr' })).toBe('fr');
  });
});

describe('projectTranslator', () => {
  let project: string;
  beforeEach(() => { project = fs.mkdtempSync(path.join(os.tmpdir(), 'run-config-')); });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  it('writes in the project language', () => {
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ locale: 'fr' }));
    expect(projectTranslator(project, {})('effects.scope.reason.noAct')).toBe("Un scénario sans When n'est pas jugé sur ses effets.");
  });

  it('writes in English when the project says nothing', () => {
    expect(projectTranslator(project, {})('effects.scope.reason.noAct')).toBe('A scenario without a When is not judged on its effects.');
  });
});

describe('usableRunConfig', () => {
  let project: string;
  beforeEach(() => { project = fs.mkdtempSync(path.join(os.tmpdir(), 'run-config-')); });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  it('keeps what can be used of a file being edited, and leaves out the rest', () => {
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ root: 5, locale: 'fr', mocks: { mountPoints: { catalog: { at: '/catalog' }, partners: { at: 5 } } }, watchUndeclared: { ignore: [1, 'audit', 2] } }));

    expect(usableRunConfig(project)).toEqual({ locale: 'fr', mocks: { mountPoints: { catalog: { at: '/catalog' }, partners: {} } }, watchUndeclared: { ignore: ['audit'] } });
  });

  it.each(['{ "root": ', 'null'])('is empty for a file that holds %s', (content) => {
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), content);

    expect(usableRunConfig(project)).toEqual({});
  });
});
