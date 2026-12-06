import type { Translator } from '../../../i18n';
import type { ReadComposedStep } from './composed-steps';
import type { ComposedArea, ComposedBox, Intention } from '../protocol';

const STATUS_CODE = /\b([1-5]\d\d)\b/;

/** The report's Box drawn from the steps as written: who acts above, what is set up, what is played, what is checked. */
export function composedBox(steps: readonly ReadComposedStep[], translate: Translator): ComposedBox {
  const indexed = steps.map((step, index) => ({ ...step, index }));
  const givens = indexed.filter(({ view }) => view.keyword === 'Given');
  const presents = givens.filter(({ declaration }) => declaration?.operation?.startsWith('Actor') === true);
  const thens = indexed.filter(({ view }) => view.keyword === 'Then');
  const statuses = thens.filter(({ declaration }) => declaration?.operation === 'HttpStatus');
  const area = (name: 'triggers' | 'inputs' | 'core' | 'outputs', inArea: readonly { index: number }[]): ComposedArea => ({
    heading: translate(`editor.composer.area.${name}`),
    steps: inArea.map(({ index }) => index),
    empty: translate(`editor.composer.empty.${name}`),
  });
  return {
    hint: hintOf(steps, translate),
    triggers: area('triggers', presents),
    inputs: area('inputs', givens.filter((step) => !presents.includes(step))),
    core: area('core', indexed.filter(({ view }) => view.keyword === 'When')),
    outputs: area('outputs', thens.filter((step) => !statuses.includes(step))),
    statuses: statuses.map(({ view, index }) => {
      const code = STATUS_CODE.exec(view.text)?.[1];
      return { step: index, code: code ?? '?', intention: intentionOf(code) };
    }),
  };
}

function intentionOf(code: string | undefined): Intention {
  if (code === undefined) return 'unchecked';
  return /^[23]/.test(code) ? 'passed' : 'failed';
}

function hintOf(steps: readonly ReadComposedStep[], translate: Translator): string {
  const toFill = steps.some(({ view }) => view.fill !== undefined && view.state === 'undefined');
  const toMigrate = steps.some(({ view }) => view.fill !== undefined && view.state === 'plain');
  if (toFill && toMigrate) return translate('editor.composer.hint.both');
  if (toFill) return translate('editor.composer.hint.fill');
  if (toMigrate) return translate('editor.composer.hint.migrate');
  return translate('editor.composer.hint.defined');
}
