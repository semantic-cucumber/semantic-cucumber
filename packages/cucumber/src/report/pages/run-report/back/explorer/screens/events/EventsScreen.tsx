import type { RefObject } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { eventsInputOf, eventsScreenOf, offersEventsView, type EventsInput } from './event-view';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { shownAt } from '../../../../../../ui/text/shown';
import { EventCard } from './EventCard';
import { useOpenEvent } from './open-event';

/** The events view, fed by the model the page holds: its list is computed again for each text typed in its filter. */
export function EventsScreen({ view: model }: { readonly view: ReportModel }) {
  const input = eventsInputOf(model);
  if (!offersEventsView(input.events))
    return (
      <>
        <EventsHead filter={null} />
        <div id="eventsList"></div>
      </>
    );
  return <EventList input={input} />;
}

function EventList({ input }: { readonly input: EventsInput }) {
  const { translate } = usePageContext();
  const [text, type] = useState('');
  const first = useRef<HTMLDivElement>(null);
  const screen = useMemo(() => eventsScreenOf(input.events, input.useCases, text), [input, text]);
  useLayoutEffect(() => {
    const container = first.current?.parentElement;
    if (container) Object.assign(container, { shownView: screen });
  });
  const open = useOpenEvent();
  return (
    <>
      <EventsHead filter={{ count: translate(screen.count), onType: type }} head={first} />
      <div id="eventsList">
        {screen.empty ? (
          <p class="muted" {...shownAt('empty')}>
            {translate(screen.empty)}
          </p>
        ) : (
          screen.groups.map((group, index) => (
            <>
              <div class="catalog-domain">
                <h2 {...shownAt(`groups.${index}.producer`)}>{translate(group.producer)}</h2>
                <span {...shownAt(`groups.${index}.count`)}>{translate(group.count)}</span>
              </div>
              <div class="catalog-cards">
                {group.cards.map((card, at) => (
                  <EventCard card={card} path={`groups.${index}.cards.${at}`} onOpen={open} />
                ))}
              </div>
            </>
          ))
        )}
      </div>
    </>
  );
}

interface Filter {
  readonly count: string;
  readonly onType: (text: string) => void;
}

/** The head of the view, its filter and its count, both silent while the view is not offered. */
function EventsHead({ filter, head }: { readonly filter: Filter | null; readonly head?: RefObject<HTMLDivElement | null> }) {
  const { translateKey } = usePageContext();
  return (
    <div class="view-head" ref={head}>
      <div>
        <h2 class="view-title" data-i18n="explore.events.title">
          {translateKey('explore.events.title')}
        </h2>
        <p class="view-lede" data-i18n="explore.events.sub">
          {translateKey('explore.events.sub')}
        </p>
      </div>
      <div class="view-filter">
        <input
          type="text"
          id="eventText"
          data-i18n-placeholder="events.filter.text"
          data-i18n-aria-label="explore.facet.freeText"
          aria-label={translateKey('explore.facet.freeText')}
          placeholder={translateKey('events.filter.text')}
          onInput={(event) => filter?.onType((event.currentTarget as HTMLInputElement).value)}
        />
        {filter === null ? (
          <span id="eventCount"></span>
        ) : (
          <span id="eventCount" {...shownAt('count')}>
            {filter.count}
          </span>
        )}
      </div>
    </div>
  );
}
