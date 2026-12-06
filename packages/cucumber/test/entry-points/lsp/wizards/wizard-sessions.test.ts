import { describe, expect, it } from 'vitest';
import { WizardSessions } from '../../../../src/entry-points/lsp/wizards/wizard-sessions';
import type { Wizard, WizardAnswers } from '../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { WizardLabels } from '../../../../src/entry-points/lsp/protocol';

const LABELS = {} as WizardLabels;

// Answers what is typed as it would be written, without keeping it: the preview follows the typing.
const typing: Wizard = {
  title: 'Typing',
  subject: 'a value',
  check: (_step, value) => (value === '' ? { ok: false, message: 'Required' } : { ok: true }),
  walk: (_answers: WizardAnswers, tentative?: readonly [string, string]) => ({
    trail: [],
    current: { kind: 'text', id: 'value', label: 'Value', question: 'Which value?', value: '', chips: [], multiline: false },
    preview: { title: 'Preview', file: 'value.ts', code: `const value = '${tentative?.[1] ?? ''}';` },
  }),
};

describe('a value checked as it is typed', () => {
  it('gives back the preview it would write when the client asks for it, without answering it', () => {
    const sessions = new WizardSessions(() => LABELS);
    const { session } = sessions.start(typing);

    expect(sessions.check(session, 'value', 'abc', true)).toEqual({ ok: true, preview: { title: 'Preview', file: 'value.ts', code: "const value = 'abc';" } });
    expect(sessions.check(session, 'value', 'abc')).toEqual({ ok: true });
    expect(sessions.move(session, { kind: 'back' }).preview?.code).toBe("const value = '';");
  });
});

// An answer the recap does not repeat is still an answer: the client goes back to it.
describe('the answers given, recapped or not', () => {
  const silent: Wizard = {
    title: 'Silent',
    subject: 'an effect',
    check: () => ({ ok: true }),
    walk: (answers: WizardAnswers) => ({
      trail: answers.map(([id, answer]) => ({ id, label: id, answer, recalled: '' })),
      current: { kind: 'text', id: `step${answers.length}`, label: 'Step', question: 'Next?', value: '', chips: [], multiline: false },
    }),
  };

  it('counts each answer given, even one the recap says nothing of', () => {
    const sessions = new WizardSessions(() => LABELS);
    const { session, answered } = sessions.start(silent);
    const moved = sessions.move(session, { kind: 'answer', step: 'step0', value: 'seen' });

    expect(answered).toBe(0);
    expect(moved.recap.lines).toEqual([]);
    expect(moved.answered).toBe(1);
    expect(sessions.move(session, { kind: 'back' }).answered).toBe(0);
  });
});
