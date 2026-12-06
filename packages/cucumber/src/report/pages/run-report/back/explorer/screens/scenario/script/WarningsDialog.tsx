import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ScriptLineShown } from './script-view';
import { useCommand } from '../../../../../../../shell/navigation/page-link';
import { usePageContext, type ViewText } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { SHOW_WARNINGS_COMMAND } from './script-commands';
import { escapeHtml } from '../../../../../../../../support/html-escape';

type Warnings = NonNullable<ScriptLineShown['warnings']>;

/** Why a step is weak: each warning, then the example of a semantic step, whose wording carries its own markup. */
export function WarningsDialog() {
  const { translateKey, translate } = usePageContext();
  const head = useRef<HTMLDivElement>(null);
  const [shown, show] = useState<{ readonly opening: number; readonly warnings: Warnings } | null>(null);
  const dialog = () => head.current?.parentElement as HTMLDialogElement | null | undefined;
  useCommand(SHOW_WARNINGS_COMMAND, (warnings: Warnings) => {
    show((now) => ({ opening: (now?.opening ?? 0) + 1, warnings }));
    const opened = dialog();
    if (opened && !opened.open) opened.showModal();
  });
  useLayoutEffect(() => {
    const opened = dialog();
    if (opened && shown !== null) Object.assign(opened, { shownView: shown.warnings });
  }, [shown]);
  useLayoutEffect(() => {
    const opened = dialog();
    if (!opened) return undefined;
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) opened.close();
    };
    opened.addEventListener('click', closeOnBackdrop);
    return () => opened.removeEventListener('click', closeOnBackdrop);
  }, []);
  const example = shown?.warnings.example ?? null;
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <h4 class="uc-dlg-h" data-i18n="explore.semanticProblem">
          {translateKey('explore.semanticProblem')}
        </h4>
        <button
          type="button"
          class="uc-dlg-x"
          id="ucWarnClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog()?.close()}
        >
          ×
        </button>
      </div>
      <div
        id="ucWarnBody"
        {...(example === null ? {} : shownAt('example'))}
        dangerouslySetInnerHTML={{ __html: shown === null ? '' : warningsMarkup(shown.warnings, translate) }}
      />
    </>
  );
}

/** The warnings, escaped, then the example of a semantic step, whose wording in the catalog carries its own markup. */
function warningsMarkup(warnings: Warnings, translate: (text: ViewText) => string): string {
  const items = warnings.items.map(
    (warning, index) =>
      `<div class="uc-warn-item"><span class="uc-warn-ic">⚠</span><span data-shown="items.${index}.message">${escapeHtml(translate(warning.message))}</span></div>`,
  );
  return `${items.join('')}${warnings.example === null ? '' : translate(warnings.example)}`;
}
