// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import type { WizardPageMessage } from '../src/messages/wizard-messages';
import { walkPage } from './walk-page.dom';
import { fileOf, LABELS, stateOf, textStep } from './wizard.fixture';

const FILES = [
  fileOf('test/integration/semantics/systems/payments.ts', true, 'Declares the system payments.'),
  fileOf('test/integration/steps/ordering.steps.ts', false, 'The definition of "Given payments is down".'),
];

function readyToWrite(): WizardPageMessage[] {
  const { walk, posted } = walkPage(textStep());
  walk.show(stateOf({ answered: 3, finished: true, files: FILES, labels: { ...LABELS, showFile: 'Show the code to be written beside the current one' } }));
  return posted;
}

const entries = () => [...document.querySelectorAll('[role="list"] > [role="listitem"]')];

afterEach(() => document.body.replaceChildren());

describe('the files the assistant will write, as a screen reader hears them', () => {
  it('lists each as a button it can press, its path first, so that two files are told apart', () => {
    readyToWrite();

    expect(entries().map((entry) => entry.children.length)).toEqual([1, 1]);
    expect(entries().map((entry) => entry.firstElementChild?.tagName)).toEqual(['BUTTON', 'BUTTON']);
    expect(entries().map((entry) => entry.firstElementChild?.getAttribute('role'))).toEqual([null, null]);
    expect(entries().map((entry, index) => entry.firstElementChild?.textContent?.startsWith(FILES[index]!.path))).toEqual([true, true]);
  });

  it('opens beside the panel the code of the file pressed', () => {
    const posted = readyToWrite();
    (entries()[1]!.firstElementChild as HTMLButtonElement).click();

    expect(posted).toContainEqual({ type: 'showFile', file: FILES[1], title: 'test/integration/steps/ordering.steps.ts (modified)' });
  });
});
