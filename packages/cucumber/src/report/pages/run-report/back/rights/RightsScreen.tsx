import { useState } from 'preact/hooks';
import { usePageContext } from '../../../../shell/start/page-context';
import type { RightsScreen as RightsView } from './rights-view';
import { BlindNote } from '../../../../ui/components/BlindNote';
import { switchClass } from '../../../../ui/components/switch-class';
import { ActorRights } from './ActorRights';
import { RightsMatrix } from './RightsMatrix';
import { RightGlyph } from './RightGlyph';
import { markGlyph, type RightMark } from './right-marks';

type Presentation = 'actor' | 'table';

const LEGEND: readonly RightMark[] = ['allowed', 'unauthenticated', 'forbidden', 'possibleLeak', 'neutralised', 'unmeasured', 'inconclusive', 'unknown'];

/** The rights tab: who may do what, read actor by actor or as a matrix. */
export function RightsScreen({ view }: { readonly view: RightsView }) {
  const { translateKey } = usePageContext();
  const [presentation, present] = useState<Presentation>('actor');
  const [shownOnce, rememberShown] = useState<readonly Presentation[]>(['actor']);
  const show = (next: Presentation) => {
    present(next);
    if (!shownOnce.includes(next)) rememberShown([...shownOnce, next]);
  };
  return (
    <>
      <div class="view-head">
        <div>
          <h2 class="view-title" data-i18n="rights.title">
            {translateKey('rights.title')}
          </h2>
          <p class="view-lede" data-i18n="rights.sub">
            {translateKey('rights.sub')}
          </p>
        </div>
        <div class="view-filter">
          <div class="actor-seg" id="rightsSwitch">
            <button data-view="actor" class={switchClass(presentation === 'actor', shownOnce.includes('actor'))} onClick={() => show('actor')}>
              <svg viewBox="0 0 16 16">
                <circle cx="8" cy="5" r="2.7" />
                <path d="M2.8 13.4a5.2 5.2 0 0 1 10.4 0" />
              </svg>
              <span data-i18n="rights.view.actor">{translateKey('rights.view.actor')}</span>
            </button>
            <button data-view="table" class={switchClass(presentation === 'table', shownOnce.includes('table'))} onClick={() => show('table')}>
              <svg viewBox="0 0 16 16">
                <rect x="2.5" y="2.5" width="11" height="11" rx="1" />
                <line x1="2.5" y1="6.5" x2="13.5" y2="6.5" />
                <line x1="6.5" y1="6.5" x2="6.5" y2="13.5" />
              </svg>
              <span data-i18n="rights.view.table">{translateKey('rights.view.table')}</span>
            </button>
          </div>
        </div>
      </div>
      <div id="rightsBlind" hidden={!view.blind}>
        {view.blind && <BlindNote source="actors" />}
      </div>
      <div id="viewActor" hidden={presentation !== 'actor'}>
        <ActorRights view={view} shown={presentation === 'actor'} />
      </div>
      <div id="viewTable" hidden={presentation !== 'table'}>
        <RightsLegend />
        <RightsMatrix view={view} />
      </div>
    </>
  );
}

/** The marks a cell can bear; the unmeasured one unfolds on how it comes about. */
function RightsLegend() {
  const { translateKey } = usePageContext();
  return (
    <div class="legend">
      {LEGEND.map((mark) => {
        const entry = (
          <>
            <RightGlyph mark={mark} glyph={markGlyph(mark)} /> <span data-i18n={`rights.legend.${mark}`}>{translateKey(`rights.legend.${mark}`)}</span>
          </>
        );
        if (mark === 'unknown')
          return (
            <>
              <span>{entry}</span>
              <span>
                <RightGlyph mark="allowed" glyph={markGlyph('allowed')} faded /> <span data-i18n="rights.legend.unproven">{translateKey('rights.legend.unproven')}</span>
              </span>
            </>
          );
        if (mark !== 'unmeasured') return <span>{entry}</span>;
        return (
          <details class="legend-more">
            <summary>{entry}</summary>
            <p data-i18n="rights.legend.unmeasured.write">{translateKey('rights.legend.unmeasured.write')}</p>
            <p data-i18n="rights.legend.unmeasured.read">{translateKey('rights.legend.unmeasured.read')}</p>
          </details>
        );
      })}
    </div>
  );
}
