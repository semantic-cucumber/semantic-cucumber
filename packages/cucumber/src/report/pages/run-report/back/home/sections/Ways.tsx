import type { HomeView } from '../home-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { WayCards } from '../../../shared/way/WayCards';
import { useHomeActions } from '../home-actions';

/** The ways of each step and their runs; a run opens its scenario as its way ran it. */
export function Ways({ ways }: { readonly ways: HomeView['ways'] }) {
  const { translateKey, translate } = usePageContext();
  const page = useHomeActions();
  return (
    <div class="home-sec" id="homeWaysSec" hidden={!ways}>
      <div class="home-h" data-i18n="home.ways.title">
        {translateKey('home.ways.title')}
      </div>
      {ways ? (
        <>
          <div class="home-sub" id="homeWaysSub" data-shown="ways.intro">
            {`${ways.intro.map(translate).join(' ')} `}
            <details class="fh-more">
              <summary>{translateKey('front.more.howPlayed')}</summary>
              <p>{translateKey('ways.how')}</p>
            </details>
          </div>
          <div id="homeWays">
            <WayCards cards={ways.cards} path="ways.cards" onRun={(key, way) => page.wayReport?.open(key, way)} />
          </div>
        </>
      ) : (
        <>
          <div class="home-sub" id="homeWaysSub"></div>
          <div id="homeWays"></div>
        </>
      )}
    </div>
  );
}
