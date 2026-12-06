import type { QuestionView } from './home-sections-view';
import { usePageContext, type ViewText } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';

interface SaidQuestion {
  readonly wording: string;
  readonly kind: string;
  readonly detail: string;
}

/** Doubts about the domain the tests raise, apart from the holes. */
export function Questions({ questions }: { readonly questions: readonly QuestionView[] }) {
  const { translateKey, translate } = usePageContext();
  const lines = translatedQuestions(questions, translate);
  // A question that lost what it names cannot be said; none is drawn, and the rest of the home all the same.
  // Thrown here, it would fail the whole report, rendered in Node.
  if (lines === null) return <div id="homeQuestions"></div>;
  return (
    <div id="homeQuestions">
      {lines.length === 0 ? (
        <div class="uc-empty">{translateKey('question.none')}</div>
      ) : (
        lines.map((line, at) => (
          <div class="q-item">
            <span {...shownAt(`questions.${at}.wording`)}>{line.wording}</span>
            <span class="q-tag">
              <span {...shownAt(`questions.${at}.kind`)}>{line.kind}</span>
              {' · '}
              <span {...shownAt(`questions.${at}.detail`)}>{line.detail}</span>
            </span>
          </div>
        ))
      )}
    </div>
  );
}

function translatedQuestions(questions: readonly QuestionView[], translate: (text: ViewText) => string): readonly SaidQuestion[] | null {
  try {
    return questions.map((question) => ({ wording: question.wording.map(translate).join(' '), kind: translate(question.kind), detail: translate(question.detail) }));
  } catch {
    return null;
  }
}
