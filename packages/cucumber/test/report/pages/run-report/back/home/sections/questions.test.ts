import { CATALOGS, createTranslator } from '../../../../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { Questions } from '../../../../../../../src/report/pages/run-report/back/home/sections/Questions';
import { renderScreen } from '../../../../../../../src/report/shell/start/render-screen';
import { pageContextOf } from '../../../../../../../src/report/shell/start/page-context';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
const QuestionsScreen = ({ view }: { readonly view: Parameters<typeof Questions>[0]['questions'] }) => Questions({ questions: view });

describe('the questions of the home', () => {
  it('says each question, its kind and its detail', () => {
    const questions = [
      { wording: [{ key: 'question.dependency.other', params: { action: 'Mail the customer', system: 'customers' } }], kind: { key: 'question.dependency' }, detail: 'Orders' },
    ];

    expect(renderScreen(QuestionsScreen, questions as never, context)).toContain(
      '“Mail the customer” — what happens if customers is unavailable? Its failure is never tested.',
    );
  });

  it('says a question of two parts as one sentence', () => {
    const questions = [
      {
        wording: [
          { key: 'question.dependency.other', params: { action: 'Mail the customer', system: 'customers' } },
          { key: 'question.dependency.other', params: { action: 'Ship the order', system: 'carrier' } },
        ],
        kind: { key: 'question.dependency' },
        detail: 'Orders',
      },
    ];

    expect(renderScreen(QuestionsScreen, questions as never, context)).toContain('Its failure is never tested. “Ship the order”');
  });

  // The template drew no question at all when one of them could not be said; the home stays drawn.
  it('draws none, as the template did, when a question lost what it names, rather than fail the whole report', () => {
    const questions = [{ wording: [{ key: 'question.dependency.other', params: {} }], kind: { key: 'question.dependency' }, detail: 'Orders' }];

    expect(renderScreen(QuestionsScreen, questions as never, context)).toBe('<div id="homeQuestions"></div>');
  });
});
