import type { HomeTracksView, TrackCard } from './home-guidance-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { Disclosure } from '../../../../../ui/components/Disclosure';
import { Text } from '../../../../../ui/components/Text';
import { shownAt } from '../../../../../ui/text/shown';
import { GuidanceCard, useOpenedCard } from '../../../shared/guidance/GuidanceCard';

/** The ways forward: which exist, their order and their words come from the view; each opens its sheet. */
export function HomeTracks({ tracks }: { readonly tracks: HomeTracksView }) {
  const { translateKey, translate } = usePageContext();
  const { opened, open } = useOpenedCard();
  if (!tracks.count) {
    return (
      <div id="homeCta" class="home-cta">
        {tracks.none && <Text tag="div" class={tracks.none.measured ? 'home-cta-ok' : 'home-cta-ok home-cta-unmeasured'} said={tracks.none.text} path="tracks.none.text" markup />}
      </div>
    );
  }
  const cards = (shown: readonly TrackCard[], path: string) => (
    <div class="home-cta-cards">
      {shown.map((track, at) => (
        <GuidanceCard
          title={track.verb}
          count={track.n}
          unit={track.unit}
          sentence={track.sentence}
          defect={track.defect}
          active={opened === track.sheet}
          path={`${path}.${at}`}
          fields={{ title: 'verb', count: 'n' }}
          onOpen={() => open(track.sheet)}
        >
          {track.others.length > 0 && (
            <div class="home-cta-note" {...shownAt(`${path}.${at}.others`)}>
              {track.others.map(translate).join(' · ')}
            </div>
          )}
          {track.note && <Text tag="div" class="home-cta-note" said={track.note} path={`${path}.${at}.note`} />}
        </GuidanceCard>
      ))}
    </div>
  );
  return (
    <div id="homeCta" class="home-cta">
      <div class="home-cta-head">
        <div class="home-cta-h">{translateKey('cta.title')}</div>
        <Text class="home-cta-count" said={tracks.count} path="tracks.count" />
      </div>
      {cards(tracks.shown, 'tracks.shown')}
      {tracks.more && (
        <Disclosure class="home-cta-more" summary={translate(tracks.more)} path="tracks.more">
          {cards(tracks.folded, 'tracks.folded')}
        </Disclosure>
      )}
    </div>
  );
}
