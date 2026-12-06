import { usePageContext } from '../../../shell/start/page-context';
import type { ForgetQuestion as ForgetQuestionView, ProjectHomeHeader } from '../project-home-view';
import { ProjectMark } from '../../../ui/components/ProjectMark';
import { shownAt } from '../../../ui/text/shown';

/** The head of a project's home: its mark, its name, where it lives, its History and Forget buttons. Without a project, the library. */
export function ProjectHeader({
  header,
  forgetShown,
  onForget,
}: {
  readonly header: ProjectHomeHeader | null;
  readonly forgetShown: boolean;
  readonly onForget: () => void;
}) {
  const { translate } = usePageContext();
  if (header === null)
    return (
      <header class="desk-head">
        <h1>Semantic Cucumber</h1>
      </header>
    );
  return (
    <header class="desk-head">
      <ProjectMark mark={header.mark} path="header.mark.letters" large />
      <div class="desk-title">
        <h1 {...shownAt('header.name')}>{header.name}</h1>
        {header.where !== null && (
          <span class="project-where" title={header.where} data-shown-title="header.where">
            <bdi {...shownAt('header.where')}>{header.where}</bdi>
          </span>
        )}
      </div>
      {header.history !== null && <HistoryOpener label={translate(header.history)} />}
      {header.forget !== null && (
        <button class="history-open" id="forgetProject" type="button" hidden={!forgetShown} {...shownAt('header.forget')} onClick={onForget}>
          {translate(header.forget)}
        </button>
      )}
    </header>
  );
}

/** The button that opens the History panel, its icon a curve: the panel listens to it. */
function HistoryOpener({ label }: { readonly label: string }) {
  return (
    <button class="history-open" id="historyOpen" type="button" {...shownAt('header.history')}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2 13.5h12" />
        <path d="M3 11l3-4 3 2.5 4-6" />
      </svg>
      {label}
    </button>
  );
}

/** The question asked before forgetting, under the head: what leaves, what stays, what brings the project back. */
export function ForgetQuestion({
  question,
  open,
  failed,
  onYes,
  onNo,
}: {
  readonly question: ForgetQuestionView;
  readonly open: boolean;
  readonly failed: boolean;
  readonly onYes: () => void;
  readonly onNo: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <div class="forget-confirm" id="forgetConfirm" role="group" hidden={!open}>
      <p {...shownAt(failed ? 'forget.failed' : 'forget.question')}>{translate(failed ? question.failed : question.question)}</p>
      <button type="button" class="forget-yes" id="forgetYes" {...shownAt('forget.yes')} onClick={onYes}>
        {translate(question.yes)}
      </button>
      <button type="button" class="forget-no" id="forgetNo" {...shownAt('forget.no')} onClick={onNo}>
        {translate(question.no)}
      </button>
    </div>
  );
}
