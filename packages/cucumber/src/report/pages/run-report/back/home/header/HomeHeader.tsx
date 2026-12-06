import { useState } from 'preact/hooks';
import type { HomeDetailsView } from '../details/home-details-view';
import type { HomeExplanationsView } from '../explanations/home-explanations-view';
import type { HomeHeaderView } from './home-header-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';
import { HomeDetails } from '../details/HomeDetails';
import { HomeExplanation } from '../explanations/HomeExplanations';
import { GaugeStat } from './HomeGauges';

/** What the reader opened under the gauges: what one of them measures, the details, or nothing. */
type Opened = { readonly explanation: string } | 'details' | null;

/** The head of a run's home: what is measured, at a glance; a gauge clicked opens what it measures. */
export function HomeHeader({
  header,
  explanations,
  details,
}: {
  readonly header: HomeHeaderView;
  readonly explanations: HomeExplanationsView;
  readonly details: HomeDetailsView;
}) {
  const { translateKey, translate } = usePageContext();
  const [opened, open] = useState<Opened>(null);
  const explained = opened !== null && opened !== 'details' ? opened.explanation : null;
  // Clicked again, a gauge folds what it opened; opened, it folds the details.
  const onGauge = (kind: string) => open(explained === kind ? null : { explanation: kind });
  return (
    <>
      {header.title && (
        <div class="hh-title">
          <span {...shownAt('header.title.project')}>{header.title.project}</span>
          {header.title.scope.length > 0 && (
            <>
              {' '}
              <span class="hh-stack" {...shownAt('header.title.scope')}>
                {header.title.scope.map(translate).join(' · ')}
              </span>
            </>
          )}
        </div>
      )}
      {header.stacksBanner && <StacksBanner banner={header.stacksBanner} />}
      <button type="button" class="hh-toggle" id="hhToggle" onClick={() => open(opened === 'details' ? null : 'details')}>
        {translateKey(opened === 'details' ? 'home.detailsOpen' : 'home.details')}
      </button>
      <div class="hh-stats">
        {header.gauges.map((gauge, at) => (
          <GaugeStat gauge={gauge} path={`header.gauges.${at}`} explained={explained} onOpen={onGauge} />
        ))}
      </div>
      <div class="hh-exp" id="hhExp" hidden={explained === null}>
        {explained !== null && <HomeExplanation kind={explained} explanations={explanations} project={header.title?.project ?? ''} />}
      </div>
      <div class="hh-more" id="hhMore" hidden={opened !== 'details'}>
        <HomeDetails details={details} quality={explanations.quality} />
      </div>
    </>
  );
}

function StacksBanner({ banner }: { readonly banner: NonNullable<HomeHeaderView['stacksBanner']> }) {
  const { translate } = usePageContext();
  return (
    <div class={`hh-banner${banner.migrating ? ' hh-banner-migrating' : ''}`}>
      <Text tag="b" said={banner.title} path="header.stacksBanner.title" />
      {' — '}
      <span {...shownAt('header.stacksBanner.stacks')}>{banner.stacks.map(translate).join(' · ')}</span>
      {banner.divergent && (
        <>
          {' '}
          <a class="hh-banner-link" href="#homeMatrixSec" {...shownAt('header.stacksBanner.divergent')}>
            {translate(banner.divergent)}
          </a>
        </>
      )}
    </div>
  );
}
