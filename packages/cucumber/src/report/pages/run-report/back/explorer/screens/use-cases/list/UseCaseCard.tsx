import { usePageContext } from '../../../../../../../shell/start/page-context';
import type { UseCaseCardShown } from './use-case-view';
import { shownAt } from '../../../../../../../ui/text/shown';

/** A use case as a card: what it does, how many cases, its answers and effects, who plays it; opened on a click or a key. */
export function UseCaseCard({ card, path, onOpen }: { readonly card: UseCaseCardShown; readonly path: string; readonly onOpen: (name: string) => void }) {
  const { translate } = usePageContext();
  const pressed = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen(card.name);
  };
  return (
    <div class="catalog-card act-card" data-name={encodeURIComponent(card.name)} role="button" tabIndex={0} onClick={() => onOpen(card.name)} onKeyDown={pressed}>
      <div>
        <h4 class="catalog-card__name" {...shownAt(`${path}.name`)}>
          {card.name}
        </h4>
        <div class="catalog-card__subtitle" {...shownAt(`${path}.sub`)}>
          {translate(card.sub)}
        </div>
      </div>
      <div class="catalog-card__figure">
        <b {...shownAt(`${path}.figure.value`)}>{card.figure.value}</b>
        <span {...shownAt(`${path}.figure.label`)}>{translate(card.figure.label)}</span>
      </div>
      <div class="badges">
        {card.outcomes.map((outcome, index) => (
          <>
            {index > 0 && ' '}
            <span class={`code http-${outcome.tone}`} {...shownAt(`${path}.outcomes.${index}.code`)}>
              {outcome.code}
            </span>
          </>
        ))}
        {card.badges.map((badge, index) => (
          <span
            class={`badge${badge.warn ? ' badge--warning' : ''}`}
            {...(badge.title === undefined ? {} : { title: translate(badge.title), 'data-shown-title': `${path}.badges.${index}.title` })}
            {...shownAt(`${path}.badges.${index}.text`)}
          >
            {`${translate(badge.text)}${badge.generic ? '*' : ''}`}
          </span>
        ))}
      </div>
      {card.actors && (
        <div class="act-actors" {...shownAt(`${path}.actors.label`)}>
          {`${translate(card.actors.label)} `}
          <b {...shownAt(`${path}.actors.names`)}>{translate(card.actors.names)}</b>
        </div>
      )}
    </div>
  );
}
