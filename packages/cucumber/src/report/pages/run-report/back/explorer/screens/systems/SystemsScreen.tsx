import type { RefObject } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { familySaidOf } from '../../../../../../ui/text/case-labels';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { systemsInputOf, systemsScreenOf, type SystemEntry, type SystemsScreen as SystemsView } from './system-view';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { FAILURE_OWED_FAMILIES } from '../../../../../../../model/dependencies/dependency-outage';
import { shownAt } from '../../../../../../ui/text/shown';
import { SystemCard } from './SystemCard';
import { useOpenSystem } from './open-system';

/** The systems view, fed by the model the page holds: its cards are computed again for each text typed and nature chosen. */
export function SystemsScreen({ view: model }: { readonly view: ReportModel }) {
  const input = systemsInputOf(model);
  if (!input.offered)
    return (
      <>
        <SystemsHead filter={null} />
        <div id="systemCards"></div>
      </>
    );
  return <SystemList entries={input.entries} />;
}

function SystemList({ entries }: { readonly entries: readonly SystemEntry[] }) {
  const { translate } = usePageContext();
  const [filter, choose] = useState({ text: '', family: '' });
  const first = useRef<HTMLDivElement>(null);
  const screen = useMemo(() => systemsScreenOf(entries, filter, FAILURE_OWED_FAMILIES, familySaidOf), [entries, filter]);
  useLayoutEffect(() => {
    const container = first.current?.parentElement;
    if (container) Object.assign(container, { shownView: screen });
  });
  const open = useOpenSystem();
  const head = {
    screen,
    count: translate(screen.count),
    onFilter: (text: string, family: string) => choose({ text, family }),
  };
  return (
    <>
      <SystemsHead filter={head} head={first} />
      <div id="systemCards">
        {screen.empty ? (
          <p class="muted" {...shownAt('empty')}>
            {translate(screen.empty)}
          </p>
        ) : (
          screen.groups.map((group, index) => (
            <>
              <div class="catalog-domain">
                <h2 {...shownAt(`groups.${index}.title`)}>{translate(group.title)}</h2>
                <span {...shownAt(`groups.${index}.count`)}>{translate(group.count)}</span>
              </div>
              <div class="catalog-cards">
                {group.cards.map((card, at) => (
                  <SystemCard card={card} path={`groups.${index}.cards.${at}`} onOpen={open} />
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
  readonly screen: SystemsView;
  readonly count: string;
  readonly onFilter: (text: string, family: string) => void;
}

/** The head of the view, its filters and its count, all silent while the view is not offered. */
function SystemsHead({ filter, head }: { readonly filter: Filter | null; readonly head?: RefObject<HTMLDivElement | null> }) {
  const { translateKey, translate } = usePageContext();
  const nature = useRef<HTMLSelectElement>(null);
  const text = useRef<HTMLInputElement>(null);
  // Either control read both, on input and on change alike, as the page did: a value set without its event still counts.
  const refilter = () => filter?.onFilter(text.current?.value ?? '', nature.current?.value ?? '');
  return (
    <div class="view-head" ref={head}>
      <div>
        <h2 class="view-title" data-i18n="explore.systems.title">
          {translateKey('explore.systems.title')}
        </h2>
        <p class="view-lede" data-i18n="explore.systems.sub">
          {translateKey('explore.systems.sub')}
        </p>
      </div>
      <div class="view-filter">
        <select
          ref={nature}
          id="systemNature"
          data-i18n-aria-label="systems.filter.nature"
          aria-label={translateKey('systems.filter.nature')}
          onInput={refilter}
          onChange={refilter}
        >
          {filter?.screen.natures.map((nature, index) => (
            <option value={nature.value} {...shownAt(`natures.${index}.label`)}>
              {translate(nature.label)}
            </option>
          ))}
        </select>
        <input
          ref={text}
          type="text"
          id="systemText"
          data-i18n-placeholder="systems.filter.text"
          data-i18n-aria-label="explore.facet.freeText"
          aria-label={translateKey('explore.facet.freeText')}
          placeholder={translateKey('systems.filter.text')}
          onInput={refilter}
          onChange={refilter}
        />
        {filter === null ? (
          <span id="systemCount"></span>
        ) : (
          <span id="systemCount" {...shownAt('count')}>
            {filter.count}
          </span>
        )}
      </div>
    </div>
  );
}
