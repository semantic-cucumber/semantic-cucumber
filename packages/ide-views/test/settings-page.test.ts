// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MessageToSettingsPage, SettingsPageMessage, SettingsState, SettingsTexts } from '../src/messages/settings-messages';
import { settingsPage } from '../src/settings-page';
import { openInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';

const texts: SettingsTexts = {
  title: 'Réglages de Semantic Cucumber',
  lead: 'Ce que montre l’extension.',
  saveFor: 'Enregistrer pour',
  workspace: 'Cet espace de travail',
  workspaceTitle: 'Dans .vscode/settings.json',
  noWorkspace: 'Aucun espace de travail ouvert',
  user: 'Moi',
  userTitle: 'Dans vos réglages',
  density: 'Densité',
  custom: 'Personnalisé : votre choix ci-dessous.',
  project: 'Projet',
  reset: 'Rétablir',
  backTo: 'Revenir à',
};

const STATE: SettingsState = {
  target: 'workspace',
  hasWorkspace: true,
  presets: [{ id: 'everything', title: 'Everything', description: 'Every lens and badge.' }],
  sections: [
    {
      title: 'Lenses',
      settings: [{ key: 'semanticCucumber.lens.box', title: 'Box lens', description: 'Opens the Box.', example: 'Box', shown: true }],
    },
  ],
  project: [{ key: 'reports', title: 'Reports', description: 'Where the runs go.', value: 'reports', defaultValue: 'reports', detected: '2 runs' }],
};

const page = () => settingsPage(TEST_HOST, texts);

function drawn(state: SettingsState = STATE) {
  const editor = openInEditor<MessageToSettingsPage, SettingsPageMessage>(page());
  editor.send({ type: 'state', state });
  return editor;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the page of the settings', () => {
  it('asks for the state once loaded', () => {
    expect(openInEditor<MessageToSettingsPage, SettingsPageMessage>(page()).posted).toEqual([{ type: 'ready' }]);
  });

  it('says its own words in the language given', () => {
    drawn();

    expect(document.querySelector('h1')!.textContent).toBe('Réglages de Semantic Cucumber');
    expect([...document.querySelectorAll('h2')].map((title) => title.textContent)).toContain('Densité');
    expect(document.getElementById('custom')!.textContent).toBe('Personnalisé : votre choix ci-dessous.');
  });

  it('says to a screen reader which destination and which density are chosen', () => {
    drawn({ ...STATE, preset: 'everything' });

    const [workspace, user] = [...document.querySelectorAll('#target button')];
    expect(workspace!.getAttribute('aria-pressed')).toBe('true');
    expect(user!.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('.preset')!.getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('custom')!.textContent).toBe('');
  });

  it('offers no workspace to save into when none is open', () => {
    drawn({ ...STATE, hasWorkspace: false });

    const workspace = document.querySelector('#target button')!;
    expect(workspace.hasAttribute('disabled')).toBe(true);
    expect(workspace.getAttribute('title')).toBe('Aucun espace de travail ouvert');
  });

  it('names a density and a setting by their title alone, their description and key said apart', () => {
    drawn();

    const preset = document.querySelector('.preset')!;
    expect(preset.getAttribute('aria-label')).toBe('Everything');
    expect(document.getElementById(preset.getAttribute('aria-describedby')!)!.textContent).toBe('Every lens and badge.');
    const checkbox = document.querySelector<HTMLInputElement>('.setting input')!;
    const [description, key] = checkbox.getAttribute('aria-describedby')!.split(' ');
    expect(document.getElementById(description!)!.textContent).toBe('Opens the Box.');
    expect(document.getElementById(key!)!.textContent).toBe('semanticCucumber.lens.box');
    expect(document.getElementById(key!)!.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector(`label[for="${checkbox.id}"]`)!.textContent).toContain('Box lens');
  });

  it('tells the editor the destination, the density and the switch chosen', () => {
    const editor = drawn();

    document.querySelectorAll<HTMLButtonElement>('#target button')[1]!.click();
    document.querySelector<HTMLButtonElement>('.preset')!.click();
    const checkbox = document.querySelector<HTMLInputElement>('.setting input')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));

    expect(editor.posted.slice(1)).toEqual([
      { type: 'target', target: 'user' },
      { type: 'preset', preset: 'everything' },
      { type: 'toggle', key: 'semanticCucumber.lens.box', shown: false },
    ]);
  });

  it('dims the example of a switch turned off', () => {
    drawn({ ...STATE, sections: [{ title: 'Lenses', settings: [{ ...STATE.sections[0]!.settings[0]!, shown: false }] }] });

    expect(document.querySelector('.setting')!.classList.contains('off')).toBe(true);
  });

  it('saves a project setting changed, and its default when emptied', () => {
    const editor = drawn();
    const input = document.querySelector<HTMLInputElement>('.project input')!;

    input.value = 'out/reports';
    input.dispatchEvent(new Event('change'));
    input.value = ' ';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(editor.posted.slice(1)).toEqual([
      { type: 'project', key: 'reports', value: 'out/reports' },
      { type: 'project', key: 'reports' },
    ]);
  });

  it('offers to go back to the default of a project setting changed, and says what it found', () => {
    const editor = drawn({ ...STATE, project: [{ ...STATE.project[0]!, value: 'out' }] });

    const reset = document.querySelector<HTMLButtonElement>('.project button')!;
    expect(reset.textContent).toBe('Rétablir');
    expect(reset.title).toBe('Revenir à reports');
    reset.click();
    expect(editor.posted.slice(1)).toEqual([{ type: 'project', key: 'reports' }]);
    expect(document.querySelector('.project .detected')!.textContent).toBe('2 runs');
  });

  it('offers no way back for a project setting at its default', () => {
    drawn();

    expect(document.querySelector('.project button')).toBeNull();
  });
});
