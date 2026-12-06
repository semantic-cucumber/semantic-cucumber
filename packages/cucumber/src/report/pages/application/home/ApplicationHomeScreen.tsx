import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { ApplicationHomeView } from './application-home-view';
import { HistoryScreen } from '../../shared/history/HistoryScreen';
import type { HistoryData, ShownJoin } from '../../shared/history/history-chart-view';
import type { HistoryScreenView } from '../../shared/history/history-screen-view';
import type { ViewText } from '../../../../support/view-text';
import { textsTranslated } from '../map/map-texts';
import { HubPanel } from '../../shared/hub/HubPanel';
import type { HubPanelView } from '../../shared/hub/hub-view';
import { MapSection, type MapSectionView } from '../map/MapSection';
import { ARRANGE_COMMAND, ARRANGE_OFFERED_EVENT } from '../../shared/rail/arrange/arrange-gestures';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { ApplicationGauges, ApplicationHeader } from './ApplicationHeader';
import { SaidSentence } from '../../server-home/SaidSentence';
import { ServiceTable } from './ServiceTable';

/** An application's home as one screen: what it adds up to, its services, the map of their exchanges, its repository, its curves. */
export interface ApplicationHomeScreenView {
  readonly application: string;
  readonly home: ApplicationHomeView;
  readonly map: MapSectionView | null;
  readonly hub: HubPanelView | null;
  readonly hubPlace: HubPlace;
  readonly history: ApplicationHistoryView | null;
}

/** Where the repository shows: its line under the title, a state of the application; its offer after what the reader came for. */
export type HubPlace = 'underTitle' | 'afterMap';

/** A service joining the application's curves, what it brought in keys of the catalog. */
export interface KeyedJoin {
  readonly at: string;
  readonly service: string;
  readonly details: Readonly<Record<string, ViewText>>;
  readonly tip: ViewText;
}

/** The History panel of an application: its measures, the services that joined them, in keys of the catalog. */
export type ApplicationHistoryView = Omit<HistoryScreenView, 'data'> & { readonly data: Omit<HistoryData, 'joins'> & { readonly joins: readonly KeyedJoin[] } };

/** The dialog of the rail, offered on this application: only where the page can write, as the rail decides. */
function useArrangeOffered(): boolean {
  const { commands, place } = usePageContext();
  const [offered, setOffered] = useState(false);
  useLayoutEffect(() => {
    // The rail, taken over before the desk, offered it already: its word was said before the desk could hear it.
    if (place.served && commands[ARRANGE_COMMAND] !== undefined) {
      setOffered(true);
      return undefined;
    }
    const offer = () => setOffered(true);
    document.addEventListener(ARRANGE_OFFERED_EVENT, offer, { once: true });
    return () => document.removeEventListener(ARRANGE_OFFERED_EVENT, offer);
  }, []);
  return offered;
}

/**
 * An application's home: the repository they share once there is one, what it adds up to, then its services, the most
 * worrying first; the map of their exchanges, the offer of a repository while there is none, their curves summed in the
 * History panel, which takes the desk's place.
 */
export function ApplicationHomeScreen({ view }: { readonly view: ApplicationHomeScreenView }) {
  const { commands, translate } = usePageContext();
  const history = useMemo(() => (view.history === null ? null : historyJoinsTranslated(view.history, translate)), [view]);
  const offered = useArrangeOffered();
  const { home } = view;
  return (
    <>
      <ApplicationHeader header={home.header} manageable={offered} onManage={() => commands[ARRANGE_COMMAND]?.(view.application)} />
      {view.hub !== null && view.hubPlace === 'underTitle' ? <HubPanel view={view.hub} /> : null}
      <p class="app-say" {...shownAt('say')}>
        <SaidSentence sentence={home.say} />
      </p>
      <ApplicationGauges view={home} />
      <ServiceTable services={home.services} />
      {home.branches === null ? null : (
        <p class="app-note" {...shownAt('branches')}>
          {translate(home.branches)}
        </p>
      )}
      {view.map === null ? null : <MapSection view={view.map} />}
      {view.hub !== null && view.hubPlace === 'afterMap' ? <HubPanel view={view.hub} /> : null}
      {history === null ? null : (
        <section class="history" id="history" hidden>
          <HistoryScreen view={history} />
        </section>
      )}
    </>
  );
}

/** The panel as its drawing reads it, the joins said in the reader's language. */
function historyJoinsTranslated(history: ApplicationHistoryView, translate: (text: ViewText) => string): HistoryScreenView {
  return { ...history, data: { ...history.data, joins: textsTranslated(history.data.joins, translate) as readonly ShownJoin[] } };
}
