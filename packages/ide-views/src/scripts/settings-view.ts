import type { ClientSetting, DisplaySetting, SettingsPageMessage, SettingsPreset, SettingsState, SettingsTexts } from '../messages/settings-messages';
import { byId, element } from './dom-element';

type PostSettings = (message: SettingsPageMessage) => void;

export function drawSettings(state: SettingsState, texts: SettingsTexts, post: PostSettings): void {
  byId('target').replaceChildren(...targetButtons(state, texts, post));
  byId('presets').replaceChildren(...state.presets.map((preset) => presetButton(preset, state.preset === preset.id, post)));
  byId('custom').textContent = state.preset === undefined ? texts.custom : '';
  byId('sections').replaceChildren(...state.sections.flatMap((section) => [element('h2', {}, section.title), ...section.settings.map((setting) => settingSwitch(setting, post))]));
  byId('project').replaceChildren(...state.project.map((setting) => projectSetting(setting, texts, post)));
}

function targetButtons(state: SettingsState, texts: SettingsTexts, post: PostSettings): HTMLElement[] {
  const workspace = state.target === 'workspace';
  const title = state.hasWorkspace ? texts.workspaceTitle : texts.noWorkspace;
  return [
    element('button', { type: 'button', class: workspace ? 'on' : '', 'aria-pressed': String(workspace), disabled: !state.hasWorkspace, title, onclick: () => post({ type: 'target', target: 'workspace' }) }, texts.workspace),
    element('button', { type: 'button', class: workspace ? '' : 'on', 'aria-pressed': String(!workspace), title: texts.userTitle, onclick: () => post({ type: 'target', target: 'user' }) }, texts.user),
  ];
}

function presetButton(preset: SettingsPreset, chosen: boolean, post: PostSettings): HTMLElement {
  const describedBy = 'preset-' + preset.id;
  const attributes = { type: 'button', class: 'preset' + (chosen ? ' on' : ''), 'aria-pressed': String(chosen), 'aria-label': preset.title, 'aria-describedby': describedBy };
  return element('button', { ...attributes, onclick: () => post({ type: 'preset', preset: preset.id }) }, element('strong', {}, preset.title), element('span', { id: describedBy }, preset.description));
}

function settingSwitch(setting: DisplaySetting, post: PostSettings): HTMLElement {
  const id = 'setting-' + setting.key.replace(/\W/g, '-');
  const toggled = (event: Event) => post({ type: 'toggle', key: setting.key, shown: (event.target as HTMLInputElement).checked });
  return element(
    'div',
    { class: 'setting' + (setting.shown ? '' : ' off') },
    element('input', { type: 'checkbox', id, checked: setting.shown, 'aria-describedby': id + '-description ' + id + '-key', onchange: toggled }),
    element('label', { for: id }, setting.title, element('span', { class: 'key', id: id + '-key', 'aria-hidden': 'true' }, setting.key)),
    element('p', { class: 'description', id: id + '-description' }, setting.description),
    element('div', { class: 'example' }, setting.example),
  );
}

function projectSetting(setting: ClientSetting, texts: SettingsTexts, post: PostSettings): HTMLElement {
  const input = element('input', { type: 'text', value: setting.value, spellcheck: 'false', 'aria-label': setting.title });
  const commit = () => {
    if (input.value !== setting.value) post({ type: 'project', key: setting.key, ...(input.value.trim() === '' ? {} : { value: input.value }) });
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commit();
  });
  const reset = setting.value === setting.defaultValue ? undefined : element('button', { type: 'button', title: texts.backTo + ' ' + setting.defaultValue, onclick: () => post({ type: 'project', key: setting.key }) }, texts.reset);
  return element(
    'div',
    { class: 'project' },
    element('label', {}, element('strong', {}, setting.title), element('span', { class: 'key' }, setting.key)),
    element('p', { class: 'description' }, setting.description),
    element('div', { class: 'row' }, input, reset),
    setting.detected ? element('p', { class: 'detected' }, setting.detected) : undefined,
  );
}
