import { useState } from 'preact/hooks';
import type { UncoveredGroups, UncoveredView } from './home-sections-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { Disclosure } from '../../../../../ui/components/Disclosure';
import { shownAt } from '../../../../../ui/text/shown';
import { MissingSource } from '../guidance/HomeGuidance';
import { readableLabel } from '../../../../../ui/text/labels';
import type { CatalogText } from '../../../../../../support/view-text';

/** The parts of the API no test covers, by tag; or why they cannot be told; or that there are none. */
export function Uncovered({ uncovered }: { readonly uncovered: UncoveredView }) {
  const { translateKey } = usePageContext();
  return (
    <div id="homeUncovered">
      {uncovered.state === 'unmeasured' ? (
        <div class="blind-note">
          <MissingSource source={uncovered.blind} path="uncovered.blind" />
        </div>
      ) : uncovered.state === 'none' ? (
        <>
          <div class="uc-empty">{translateKey('home.uncovered.none')}</div>
          <MisnamedKeys notes={uncovered.misnamedKeys} />
        </>
      ) : (
        <UncoveredTags uncovered={uncovered} />
      )}
    </div>
  );
}

/** A key of domainTags that names no domain leaves its tags without one: a note beside the answer, not the answer. */
function MisnamedKeys({ notes }: { readonly notes: readonly CatalogText[] }) {
  const { translate, translateKey } = usePageContext();
  return (
    <>
      {notes.map((note, at) => (
        <p class="home-routes-note home-routes-misnamed" {...shownAt(`uncovered.misnamedKeys.${at}`)}>
          <b>{translateKey('home.uncovered.misnamedNote')}</b> {translate(note)}
        </p>
      ))}
    </>
  );
}

/** Each tag opens its routes; the tags past the first few on demand, and folding them back folds their routes. */
function UncoveredTags({ uncovered }: { readonly uncovered: UncoveredGroups }) {
  const { translateKey, translate } = usePageContext();
  const [opened, setOpened] = useState<readonly number[]>([]);
  const [allShown, showAll] = useState(false);
  const toggle = (at: number) => setOpened(opened.includes(at) ? opened.filter((other) => other !== at) : [...opened, at]);
  const toggleAll = () => {
    if (allShown) setOpened(opened.filter((at) => at < uncovered.shownGroups));
    showAll(!allShown);
  };
  const note = uncovered.note.map(translate).join(' ');
  return (
    <div class="home-routes">
      <div class="eyebrow">{translateKey('home.uncovered.byTag')}</div>
      {uncovered.groups.map((group, at) => (
        <>
          <button
            type="button"
            class="home-routes-tag"
            data-i={at}
            aria-expanded={opened.includes(at) ? 'true' : 'false'}
            hidden={at >= uncovered.shownGroups && !allShown}
            onClick={() => toggle(at)}
          >
            <span class="home-uncov-name" {...shownAt(`uncovered.groups.${at}.name`)}>
              {'tag' in group.name ? readableLabel(group.name.tag) : translate(group.name)}
            </span>
            <span class="home-uncov-n" {...shownAt(`uncovered.groups.${at}.routes.length`)}>
              {group.routes.length}
            </span>
            {group.split.length > 0 && (
              <span class="home-uncov-split" {...shownAt(`uncovered.groups.${at}.split`)}>
                {group.split.map(translate).join(' · ')}
              </span>
            )}
          </button>
          <div class="home-routes-list" hidden={!opened.includes(at)}>
            {group.routes.map((route, rank) => (
              <UncoveredRoute route={route} path={`uncovered.groups.${at}.routes.${rank}`} />
            ))}
          </div>
        </>
      ))}
      {uncovered.more && (
        <button type="button" class="home-more" id="homeUncovMore" {...shownAt('uncovered.more')} onClick={toggleAll}>
          {allShown ? translateKey('common.seeLess') : translate(uncovered.more)}
        </button>
      )}
      {note && (
        <p class="home-routes-note" {...shownAt('uncovered.note')}>
          {note}
        </p>
      )}
      <MisnamedKeys notes={uncovered.misnamedKeys} />
      <Disclosure class="home-routes-why" summary={translateKey('home.uncovered.why')}>
        <p dangerouslySetInnerHTML={{ __html: translateKey('home.uncovered.sub') }} />
      </Disclosure>
    </div>
  );
}

function UncoveredRoute({ route, path }: { readonly route: UncoveredGroups['groups'][number]['routes'][number]; readonly path: string }) {
  const { translateKey } = usePageContext();
  return (
    <span class="home-uncov-route">
      <b {...shownAt(`${path}.method`)}>{route.method}</b> <span {...shownAt(`${path}.path`)}>{route.path}</span>
      {route.called && (
        <>
          {' '}
          <span class="home-routes-called" title={translateKey('home.uncovered.calledHint')}>
            {translateKey('home.uncovered.called')}
          </span>
        </>
      )}
    </span>
  );
}
