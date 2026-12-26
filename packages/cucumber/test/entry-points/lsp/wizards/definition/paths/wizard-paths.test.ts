import { describe, expect, it } from 'vitest';
import type { WizardStep } from '../../../../../../src/entry-points/lsp/protocol';
import type { Walk, Wizard, WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { DEFAULT_BOUNDS, explore, type WizardPath } from './wizard-paths';

const choice = (id: string, options: readonly string[], pinned: readonly string[] = []): WizardStep => ({
  kind: 'choice',
  id,
  label: id,
  question: `${id}?`,
  sections: [
    {
      options: options.map((option) => ({
        id: option,
        label: option,
        tags: [],
      })),
    },
  ],
  pinned: pinned.map((option) => ({ id: option, label: option, tags: [] })),
  filters: [],
});
const text = (id: string, extra: Partial<Extract<WizardStep, { kind: 'text' }>> = {}): WizardStep => ({
  kind: 'text',
  id,
  label: id,
  question: `${id}?`,
  value: '',
  chips: [],
  multiline: false,
  ...extra,
});
const finished: Walk = { trail: [], result: { edit: {} } };

/** An assistant whose next question is what `next` says of the answers given. */
function wizardOf(
  next: (given: ReadonlyMap<string, string>) => WizardStep | 'finished' | 'empty' | 'throw',
  accepts: (step: string, value: string) => boolean = () => true,
): Wizard {
  return {
    title: 'fake',
    subject: 'fake',
    check: (step, value) => ({ ok: accepts(step, value) }),
    walk: (answers: WizardAnswers) => {
      const asked = next(new Map(answers));
      if (asked === 'throw') throw new Error('broken');
      if (asked === 'finished') return finished;
      if (asked === 'empty') return { trail: [] };
      return { trail: [], current: asked };
    },
  };
}

const ends = (wizard: Wizard) =>
  explore(wizard, () => ['typed']).paths.map((path) => [path.answers.map(([id, value]) => `${id}=${value}`).join(' '), path.end.kind]);

describe('exploring the paths of an assistant', () => {
  it('stops at the first path it was sent to find', () => {
    const wizard = wizardOf((given) => (given.has('what') ? 'finished' : choice('what', ['a', 'b', 'c'])));

    const { paths } = explore(wizard, () => ['typed'], DEFAULT_BOUNDS, (path) => path.answers.some(([, value]) => value === 'b'));

    expect(paths.map((path) => path.answers)).toEqual([[['what', 'a']], [['what', 'b']]]);
  });

  describe('with a guide', () => {
    // Closest to « b » then « y », which the walk tells by its preview, as the assistant does.
    const previewing: Wizard = {
      ...wizardOf(() => 'finished'),
      walk: (answers) => {
        const given = new Map(answers);
        const preview = { title: '', file: '', code: answers.map(([, value]) => value).join('') };
        if (!given.has('what')) return { trail: [], current: choice('what', ['a', 'b', 'c']) };
        if (!given.has('which')) return { trail: [], current: choice('which', ['x', 'y']), preview };
        return { ...finished, preview };
      },
    };
    const guide = ({ preview }: Walk) => (preview === undefined ? undefined : [...preview.code].filter((letter, index) => letter !== 'by'[index]).length);
    const codes = (paths: readonly WizardPath[]) => paths.map((path) => path.answers.map(([, value]) => value).join(''));

    it('walks first the answers it says the closest', () => {
      const { paths } = explore(previewing, () => [], DEFAULT_BOUNDS, (path) => codes([path])[0] === 'by', guide);

      expect(codes(paths)).toEqual(['by']);
    });

    it('still walks every path when none is the one looked for', () => {
      const { paths } = explore(previewing, () => [], DEFAULT_BOUNDS, () => false, guide);

      expect(codes(paths).sort()).toEqual(['ax', 'ay', 'bx', 'by', 'cx', 'cy']);
    });

    it('keeps what the assistant throws as the end of its path', () => {
      const wizard = wizardOf((given) => (given.has('what') ? 'throw' : choice('what', ['a'])));

      expect(explore(wizard, () => [], DEFAULT_BOUNDS, () => false, guide).paths.map((path) => path.end.kind)).toEqual(['thrown']);
    });
  });

  it('walks each option of a choice to its end', () => {
    const wizard = wizardOf((given) => (given.has('what') ? 'finished' : choice('what', ['a', 'b'], ['new'])));

    expect(ends(wizard)).toEqual([
      ['what=a', 'finished'],
      ['what=b', 'finished'],
      ['what=new', 'finished'],
    ]);
  });

  it('types the first text the assistant accepts, and leaves it for later when it may wait', () => {
    const wizard = wizardOf(
      (given) => (given.has('name') ? 'finished' : text('name', { placeholder: 'refused', later: 'Later' })),
      (_step, value) => value === 'typed',
    );

    expect(ends(wizard)).toEqual([
      ['name=typed', 'finished'],
      ['name=', 'finished'],
    ]);
  });

  it('ticks all the boxes, none, and each alone', () => {
    const wizard = wizardOf((given) =>
      given.has('columns')
        ? 'finished'
        : {
            kind: 'checks',
            id: 'columns',
            label: 'columns',
            question: 'columns?',
            items: [
              { id: 'x', label: 'x', checked: true },
              { id: 'y', label: 'y', checked: false },
            ],
          },
    );

    expect(ends(wizard).map(([answers]) => answers)).toEqual(['columns=["x"]', 'columns=["x","y"]', 'columns=[]', 'columns=["y"]']);
  });

  it('tells a choice without any option, a question nothing answers and an end with nothing to write from a finished path', () => {
    expect(ends(wizardOf(() => choice('system', [])))).toEqual([['', 'deadEnd']]);
    expect(
      ends(
        wizardOf(
          () => text('name'),
          () => false,
        ),
      ),
    ).toEqual([['', 'deadEnd']]);
    expect(ends(wizardOf(() => 'empty'))).toEqual([['', 'deadEnd']]);
  });

  it('tells a question asked again once answered', () => {
    expect(ends(wizardOf(() => choice('what', ['a'])))).toEqual([['what=a', 'deadEnd']]);
  });

  it('keeps what the assistant throws as the end of its path', () => {
    expect(ends(wizardOf((given) => (given.has('what') ? 'throw' : choice('what', ['a']))))).toEqual([['what=a', 'thrown']]);
  });

  it('keeps a blocked question as the end of its path', () => {
    expect(
      ends(
        wizardOf(() => ({
          kind: 'blocked',
          id: 'stop',
          label: 'stop',
          question: 'Declare an actor first.',
        })),
      ),
    ).toEqual([['', 'blocked']]);
  });

  it('goes on to another effect once, then only finishes', () => {
    const wizard = wizardOf((given) => {
      if (!given.has('more1')) return choice('more1', ['done', 'more']);
      if (given.get('more1') === 'done') return 'finished';
      return given.has('more2') ? 'finished' : choice('more2', ['done', 'more']);
    });

    expect(ends(wizard)).toEqual([
      ['more1=done', 'finished'],
      ['more1=more more2=done', 'finished'],
    ]);
  });

  it('walks every option of a question that changes nothing before it once, then only its first', () => {
    const wizard = wizardOf((given) => {
      if (!given.has('what')) return choice('what', ['a', 'b']);
      return given.has('file') ? 'finished' : choice('file', ['one', 'two']);
    });

    expect(ends(wizard).map(([answers]) => answers)).toEqual(['what=a file=one', 'what=a file=two', 'what=b file=one']);
  });

  it('stops walking past the number of paths allowed', () => {
    const wizard = wizardOf((given) => (given.has('what') ? 'finished' : choice('what', ['a', 'b', 'c'])));

    expect(explore(wizard, () => [], { ...DEFAULT_BOUNDS, paths: 2 }).paths.map((path) => path.end.kind)).toEqual(['finished', 'finished', 'cut']);
  });

  it('remarks an option offered twice', () => {
    const wizard = wizardOf((given) => (given.has('what') ? 'finished' : choice('what', ['a'], ['a'])));

    expect(explore(wizard, () => []).remarks.map((remark) => remark.remark)).toEqual(['options offered twice: a']);
  });
});
