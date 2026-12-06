import { useLayoutEffect, useRef } from 'preact/hooks';
import type { FrontWaysSectionScreen } from './front-home-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { WayCards } from '../../shared/way/WayCards';
import { FrontActions } from './FrontActions';
import { FrontGauges, FrontHead, FrontHeld, FrontTodo } from './FrontHealth';
import type { FrontHomePageView } from './front-home-input';
import { FrontInventory } from './FrontInventory';
import { FrontRights } from './FrontRights';
import { useFrontOpeners } from '../front-openers';
import { MoreAbout } from './MoreAbout';

/** The home of a front: the run's health, what is left to do, its ways, its pages to strengthen, its rights. */
export function FrontHomeScreen({ view }: { readonly view: FrontHomePageView | null }) {
  return view === null ? null : <FrontHome view={view} />;
}

function FrontHome({ view }: { readonly view: FrontHomePageView }) {
  const screen = view.screen;
  const body = useRef<HTMLDivElement>(null);
  const openers = useFrontOpeners();
  useLayoutEffect(() => {
    const container = body.current?.parentElement;
    if (container) Object.assign(container, { shownView: screen });
  }, [screen]);
  const openPage = openers.openPage;
  const openScenario = (key: string, way: string) => openers.openScenario(key, way);
  const toSection = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div class="fh" ref={body}>
      <FrontHead head={screen.head} />
      {screen.gauges ? (
        <FrontGauges gauges={screen.gauges} onSection={toSection} />
      ) : (
        <FrontInventory inventory={screen.inventory!} onDraft={(at) => openScenario(view.draftKeys[at]!, '')} />
      )}
      {screen.todo && <FrontTodo todo={screen.todo} />}
      {screen.held.length > 0 && <FrontHeld held={screen.held} />}
      {screen.ways && <FrontWays ways={screen.ways} onRun={openScenario} />}
      {screen.actions && <FrontActions actions={screen.actions} onPage={openPage} />}
      {screen.rights && <FrontRights rights={screen.rights} onPage={openPage} />}
    </div>
  );
}

/** Each step done several ways, and how the run played them. */
function FrontWays({ ways, onRun }: { readonly ways: FrontWaysSectionScreen; readonly onRun: (key: string, way: string) => void }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="fh-h" id="fhWays" {...shownAt('ways.title')}>
        {translate(ways.title)}
        <span class="n" {...shownAt('ways.steps')}>
          {translate(ways.steps)}
        </span>
      </div>
      <p class="fh-sub" {...shownAt('ways.intro')}>
        {ways.intro.map(translate).join(' ')}
      </p>
      <MoreAbout more={ways.more} path="ways.more" />
      <WayCards cards={ways.cards} path="ways.cards" onRun={onRun} />
    </>
  );
}
