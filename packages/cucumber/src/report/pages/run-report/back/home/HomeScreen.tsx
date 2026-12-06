import type { HomeView } from './home-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { HomeDomains } from './domains/HomeDomains';
import { HomeGuidance } from './guidance/HomeGuidance';
import { HomeHeader } from './header/HomeHeader';
import { HomeTracks } from './guidance/HomeTracks';
import { Migration } from './sections/Migration';
import { Questions } from './sections/Questions';
import { StackMatrix } from './sections/StackMatrix';
import { Uncovered } from './sections/Uncovered';
import { Ways } from './sections/Ways';

/** The home of a run, each part placed from the view; what leads elsewhere goes through the page. */
export function HomeScreen({ view }: { readonly view: HomeView }) {
  const { translateKey } = usePageContext();
  return (
    <>
      <div id="homeHeader" class="home-header">
        <HomeHeader header={view.header} explanations={view.explanations} details={view.details} />
      </div>
      <HomeGuidance blind={view.blind} />
      <HomeTracks tracks={view.tracks} />
      <StackMatrix matrix={view.stackMatrix} />
      <Migration migration={view.migration} />
      <Ways ways={view.ways} />
      <div class="home-data">
        {view.uncovered !== null && (
          <div class="home-sec home-uncovered-sec" id="homeUncoveredSec">
            <div class="home-h" data-i18n="home.uncovered.title">
              {translateKey('home.uncovered.title')}
            </div>
            <Uncovered uncovered={view.uncovered} />
          </div>
        )}
        <div class="home-sec" id="homeBetterSec">
          <div class="home-sec-head">
            <div class="home-h" data-i18n="home.better.title">
              {translateKey('home.better.title')}
            </div>
            <span class="home-sec-aside" data-i18n="home.better.aside">
              {translateKey('home.better.aside')}
            </span>
          </div>
          <HomeDomains domains={view.domains} />
        </div>
      </div>
      <div class="home-sec" id="homeQuestionsSec">
        <div class="home-h" data-i18n="home.questions.title">
          {translateKey('home.questions.title')}
        </div>
        <div class="home-sub" data-i18n-html="home.questions.sub" dangerouslySetInnerHTML={{ __html: translateKey('home.questions.sub') }} />
        <Questions questions={view.questions} />
      </div>
    </>
  );
}
