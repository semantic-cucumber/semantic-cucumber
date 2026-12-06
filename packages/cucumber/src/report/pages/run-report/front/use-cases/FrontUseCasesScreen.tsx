import { useMemo, useState } from 'preact/hooks';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../shell/start/page-context';
import { markupTranslatorOf } from '../../../../shell/translation/markup-translation';
import { shownAt } from '../../../../ui/text/shown';
import { UseCaseCard } from '../../back/explorer/screens/use-cases/list/UseCaseCard';
import { NOTHING_CHOSEN, USE_CASE_LABELS } from '../../back/explorer/screens/use-cases/list/UseCasesScreen';
import { useCasesInputOf, useCasesScreenOf } from '../../back/explorer/screens/use-cases/list/use-case-view';
import { useOpenSheet } from '../../back/explorer/screens/use-cases/sheet/open-sheet';

/** The use cases of a front, as the cards of the back's list: a front has no API nor mail to filter by, only their name. */
export function FrontUseCasesScreen({ view: model }: { readonly view: ReportModel }) {
  const { translate, translateKey, locale } = usePageContext();
  const [text, setText] = useState('');
  const input = useMemo(() => useCasesInputOf(model), [model]);
  const screen = useMemo(() => useCasesScreenOf(input.useCases, input.scenarios, { ...NOTHING_CHOSEN, text }, null, input.actorKinds, USE_CASE_LABELS), [input, text]);
  const openDetail = useOpenSheet();
  return (
    <>
      <div class="view-head">
        <div>
          <h2 class="view-title">{translateKey('explore.actions.title')}</h2>
          <p class="view-lede">{translateKey('front.useCases.lede')}</p>
        </div>
        {input.useCases.length > 0 && (
          <div class="view-filter">
            <input
              type="text"
              id="fuText"
              aria-label={translateKey('explore.facet.freeText')}
              placeholder={translateKey('explore.facet.actionName')}
              onInput={(typed) => setText((typed.target as HTMLInputElement).value)}
            />
            <span {...shownAt('count')} dangerouslySetInnerHTML={{ __html: markupTranslatorOf(translateKey, locale)(screen.count) }} />
          </div>
        )}
      </div>
      {input.useCases.length === 0 ? (
        <p class="muted">{translateKey('front.useCases.none')}</p>
      ) : (
        screen.groups.map((group, index) => (
          <>
            <div class="catalog-domain">
              <h2 {...shownAt(`groups.${index}.title`)}>{translate(group.title)}</h2>
              <span {...shownAt(`groups.${index}.count`)}>{translate(group.count)}</span>
            </div>
            <div class="catalog-cards">
              {group.cards.map((card, rank) => (
                <UseCaseCard card={card} path={`groups.${index}.cards.${rank}`} onOpen={openDetail} />
              ))}
            </div>
          </>
        ))
      )}
    </>
  );
}
