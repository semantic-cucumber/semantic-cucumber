import { useLayoutEffect, useRef } from 'preact/hooks';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { FaithfulView, SeveralActsNotice } from './several-acts-notice';

type Viewed = HTMLElement & { shownView?: unknown };

const SEE_KEYS = { sequence: 'box.severalActs.see.sequence', replay: 'box.severalActs.see.replay' } as const;

/** In place of the Box of a scenario that plays several acts: its acts, why no Box, the remedy, the views that show them. */
export function SeveralActsBox({ notice, onSee }: { readonly notice: SeveralActsNotice; readonly onSee: (view: FaithfulView) => void }) {
  const { translate, translateKey } = usePageContext();
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    (section.current as Viewed).shownView = notice;
  }, [notice]);
  return (
    <section class="uc-several-acts" ref={section}>
      <h3 {...shownAt('title')}>{translate(notice.title)}</h3>
      <p {...shownAt('why')}>{translate(notice.why)}</p>
      <h4>{translateKey('box.severalActs.actsHeading')}</h4>
      <ol class="uc-several-acts-list">
        {notice.acts.map((act, index) => (
          <li {...shownAt(`acts.${index}`)}>{act}</li>
        ))}
      </ol>
      <p class="uc-several-acts-remedy" {...shownAt('remedy')}>
        {translate(notice.remedy)}
      </p>
      <div class="uc-several-acts-example">
        <span class="example-label">{translateKey('incomplete.example.bad')}</span>
        <pre {...shownAt('example.bad')}>{translate(notice.example.bad)}</pre>
        <span class="example-label">{translateKey('incomplete.example.ok')}</span>
        <pre {...shownAt('example.ok')}>{translate(notice.example.ok)}</pre>
      </div>
      {notice.views.length === 0 ? null : (
        <div class="uc-several-acts-views">
          {notice.views.map((view) => (
            <button type="button" class="uc-several-acts-see" onClick={() => onSee(view)}>
              {translateKey(SEE_KEYS[view])}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
