import { usePageContext } from '../../../../../../shell/start/page-context';
import type { EventCardShown, UseCaseRowShown } from './event-view';
import { shownAt } from '../../../../../../ui/text/shown';

/** An event as a card: its topic, how many scenarios receive it, its marks, the use cases it triggers; opened on a click or a key. */
export function EventCard({ card, path, onOpen }: { readonly card: EventCardShown; readonly path: string; readonly onOpen: (id: string) => void }) {
  const { translate } = usePageContext();
  const never = card.badges.some((badge) => typeof badge === 'object' && 'key' in badge && badge.key === 'events.neverReceived');
  const pressed = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen(card.id);
  };
  return (
    <div
      class={`catalog-card event-card${never ? ' event-card--never-received' : ''}`}
      data-event={encodeURIComponent(card.id)}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(card.id)}
      onKeyDown={pressed}
    >
      <div>
        <h4 class="catalog-card__name" {...shownAt(`${path}.id`)}>
          {card.id}
        </h4>
        <div class="catalog-card__subtitle" {...shownAt(`${path}.topic`)}>
          {translate(card.topic)}
        </div>
      </div>
      {card.figure && (
        <div class="catalog-card__figure">
          <b {...shownAt(`${path}.figure.value`)}>{card.figure.value}</b>
          <span {...shownAt(`${path}.figure.label`)}>{translate(card.figure.label)}</span>
        </div>
      )}
      <div class="badges">
        {card.badges.map((badge, index) => (
          <span class="badge" {...shownAt(`${path}.badges.${index}`)}>
            {translate(badge)}
          </span>
        ))}
      </div>
      <ul class="event-checklist">
        {card.useCases.map((summary, index) => (
          <UseCaseRow summary={summary} path={`${path}.useCases.${index}`} />
        ))}
      </ul>
    </div>
  );
}

export function UseCaseRow({ summary, path }: { readonly summary: UseCaseRowShown; readonly path: string }) {
  return (
    <li class={`event-checklist__item${summary.complete ? ' event-checklist__item--covered' : ''}`} {...shownAt(`${path}.name`)}>
      <span class="event-checklist__dot"></span>
      {summary.name}
      <span class="event-checklist__count" {...shownAt(`${path}.count`)}>
        {summary.count}
      </span>
    </li>
  );
}
