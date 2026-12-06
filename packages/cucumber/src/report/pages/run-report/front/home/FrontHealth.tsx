import type { FrontHomeScreen, FrontTodoScreen } from './front-home-view';
import type { FrontGaugeScreen } from './front-health';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { usePageContext } from '../../../../shell/start/page-context';
import { useState } from 'preact/hooks';
import { shownAt } from '../../../../ui/text/shown';
import { Text } from '../../../../ui/components/Text';
import { GuidanceCard, useOpenedCard } from '../../shared/guidance/GuidanceCard';

/** The head of a front's home: its project and what it counts. */
export function FrontHead({ head }: { readonly head: FrontHomeScreen['head'] }) {
  const { translate } = usePageContext();
  return (
    <div class="fh-head">
      {head.title !== null ? (
        <h1 class="fh-title" {...shownAt('head.title')}>
          {head.title}
        </h1>
      ) : (
        <span></span>
      )}
      {head.inventory && (
        <span class="fh-inv" {...shownAt('head.inventory')}>
          {translate(head.inventory)}
        </span>
      )}
    </div>
  );
}

/** The run's health, a measure each; a measure clicked opens what it measures, and leads from there to its section. */
export function FrontGauges({ gauges, onSection }: { readonly gauges: readonly FrontGaugeScreen[]; readonly onSection: (section: string) => void }) {
  const [explained, explain] = useState<number | null>(null);
  const opened = explained === null ? undefined : gauges[explained];
  return (
    <>
      <div class="hh-stats">
        {gauges.map((gauge, index) => (
          <GaugeTile gauge={gauge} at={`gauges.${index}`} active={explained === index} onOpen={() => explain(explained === index ? null : index)} />
        ))}
      </div>
      <div class="hh-exp" hidden={opened === undefined}>
        {opened !== undefined && <GaugeExplanation gauge={opened} at={`gauges.${explained}`} onSection={onSection} />}
      </div>
    </>
  );
}

function GaugeTile({ gauge, at, active, onOpen }: { readonly gauge: FrontGaugeScreen; readonly at: string; readonly active: boolean; readonly onOpen: () => void }) {
  const { translate } = usePageContext();
  return (
    <button type="button" class={`hh-stat${active ? ' active' : ''}`} {...(gauge.section ? { 'data-go': gauge.section } : {})} onClick={onOpen}>
      <div class="hh-label" {...shownAt(`${at}.label`)}>
        {capitalizeFirst(translate(gauge.label))}
      </div>
      {gauge.none ? (
        <div class="hh-none" {...shownAt(`${at}.none`)}>
          {translate(gauge.none)}
        </div>
      ) : (
        <>
          <div class="hh-val">
            <span class="hh-pct" {...shownAt(`${at}.percent`)}>{translate({ key: 'percent.shown', params: { percent: gauge.percent } })}</span>
            <span class="hh-frac" {...(gauge.breakdown ? { title: translate(gauge.breakdown), 'data-shown-title': `${at}.breakdown` } : {})} {...shownAt(`${at}.fraction`)}>
              {translate(gauge.fraction)}
            </span>
          </div>
          <span class="meter">
            <span class={`meter-fill t-${gauge.tier}`} style={`width:${gauge.percent}%`}></span>
          </span>
        </>
      )}
    </button>
  );
}

function GaugeExplanation({ gauge, at, onSection }: { readonly gauge: FrontGaugeScreen; readonly at: string; readonly onSection: (section: string) => void }) {
  const { translate } = usePageContext();
  const section = gauge.section;
  return (
    <>
      <Text said={gauge.explanation} path={`${at}.explanation`} markup />
      {gauge.go && section && (
        <>
          {' '}
          <button type="button" class="hh-exp-go" {...shownAt(`${at}.go`)} onClick={() => onSection(section)}>
            {translate(gauge.go)}
          </button>
        </>
      )}
    </>
  );
}

/** What is left to do, a card per check, each opening the sheet that explains it and says how to lift it. */
export function FrontTodo({ todo }: { readonly todo: FrontTodoScreen }) {
  const { translate } = usePageContext();
  const { opened, open } = useOpenedCard();
  return (
    <div class="home-cta">
      <div class="home-cta-head">
        <div class="home-cta-h" {...shownAt('todo.title')}>
          {translate(todo.title)}
        </div>
        <span class="home-cta-count" {...shownAt('todo.count')}>
          {translate(todo.count)}
        </span>
      </div>
      <div class="home-cta-cards">
        {todo.cards.map((card, index) => {
          const at = `todo.cards.${index}`;
          return (
            <GuidanceCard
              title={card.title}
              count={card.missing}
              unit={card.unit}
              sentence={card.sentence}
              defect={card.defect}
              active={opened === card.key}
              path={at}
              fields={{ title: 'title', count: 'missing' }}
              onOpen={() => open(card.key)}
            />
          );
        })}
      </div>
    </div>
  );
}

/** The guarantees the run already holds. */
export function FrontHeld({ held }: { readonly held: FrontHomeScreen['held'] }) {
  const { translate } = usePageContext();
  return (
    <div class="fh-helds">
      {held.map((text, index) => (
        <span class="fh-held" {...shownAt(`held.${index}`)}>
          {`✓ ${translate(text)}`}
        </span>
      ))}
    </div>
  );
}
