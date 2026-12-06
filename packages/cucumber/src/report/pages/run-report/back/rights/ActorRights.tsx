import { useState } from 'preact/hooks';
import { usePageContext } from '../../../../shell/start/page-context';
import type { ActorDetailShown, RightsScreen, SegmentShown } from './rights-view';
import { shownAt } from '../../../../ui/text/shown';
import { switchClass } from '../../../../ui/components/switch-class';
import { useOpenSheet } from '../explorer/screens/use-cases/sheet/open-sheet';
import { RightGlyph } from './RightGlyph';

/** The icon carries only the family (person or machine); the badge names the subtype. */
function ActorIcon({ icon }: { readonly icon: SegmentShown['icon'] }) {
  if (icon === 'person')
    return (
      <svg viewBox="0 0 16 16">
        <circle cx="8" cy="5" r="2.7" />
        <path d="M2.8 13.4a5.2 5.2 0 0 1 10.4 0" />
      </svg>
    );
  return (
    <svg viewBox="0 0 16 16">
      <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
      <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
      <circle cx="5" cy="4.6" r=".6" />
      <circle cx="5" cy="11.4" r=".6" />
    </svg>
  );
}

/** The rights read actor by actor: a segment of actors, their cards, and the use cases of the actor chosen. */
export function ActorRights({ view, shown }: { readonly view: RightsScreen; readonly shown: boolean }) {
  const { translate } = usePageContext();
  const [segment, chooseSegment] = useState(view.segments[0]?.segment ?? 'human');
  const [everChosen, rememberChosen] = useState<readonly string[]>([segment]);
  const [actor, chooseActor] = useState<string | null>(null);
  const at = view.segments.findIndex((each) => each.segment === segment);
  const current = view.segments[at];
  const cards = current?.cards ?? [];
  // A segment opens on the actor last chosen when it lists them, else on its first.
  const chosen = cards.some((card) => card.actor === actor) ? actor : (cards[0]?.actor ?? null);
  const choose = (next: SegmentShown['segment']) => {
    chooseSegment(next);
    chooseActor(null);
    rememberChosen(everChosen.includes(next) ? everChosen : [...everChosen, next]);
  };
  return (
    <>
      <div class="actor-seg rights-kinds" id="actorSeg" hidden={!shown}>
        {view.segments.map(({ segment: each, label }, index) => (
          <button data-seg={each} class={switchClass(each === segment, everChosen.includes(each))} {...shownAt(`segments.${index}.label`)} onClick={() => choose(each)}>
            {translate(label)}
          </button>
        ))}
      </div>
      <div class="actor-cards" id="actorCards">
        {current &&
          cards.map((card, index) => (
            <div class={`acard${card.actor === chosen ? ' on' : ''}`} data-actor={card.actor} onClick={() => chooseActor(card.actor)}>
              <ActorIcon icon={current.icon} />
              <div class="an" {...shownAt(`segments.${at}.cards.${index}.name`)}>
                {card.name}
              </div>
              {card.nature && (
                <div class="ak" {...shownAt(`segments.${at}.cards.${index}.nature`)}>
                  {translate(card.nature)}
                </div>
              )}
              <div class="ac" {...shownAt(`segments.${at}.cards.${index}.count`)}>
                {translate(card.count)}
              </div>
            </div>
          ))}
      </div>
      <div id="actorView">{chosen !== null && <ActorDetail view={view} actor={chosen} />}</div>
    </>
  );
}

function ActorDetail({ view, actor }: { readonly view: RightsScreen; readonly actor: string }) {
  const { translate } = usePageContext();
  const openDetail = useOpenSheet();
  const at = view.details.findIndex((each) => each.actor === actor);
  const detail: ActorDetailShown | undefined = view.details[at];
  if (detail === undefined) return null;
  const path = `details.${at}`;
  return (
    <>
      <h2 class="rights-h" {...shownAt(`${path}.title`)}>
        {translate(detail.title)}
      </h2>
      <div class="dgrid">
        {detail.domains.map((domain, index) => (
          <div class="domcard">
            <h4 {...shownAt(`${path}.domains.${index}.label`)}>
              {translate(domain.label)} <small {...shownAt(`${path}.domains.${index}.count`)}>{domain.count}</small>
            </h4>
            {domain.actions.map((action, row) => (
              <div class="act-row" data-name={encodeURIComponent(action.action)} onClick={() => openDetail(action.action)}>
                <span>
                  <RightGlyph
                    mark={action.mark}
                    glyph={action.glyph}
                    path={`${path}.domains.${index}.actions.${row}.glyph`}
                    unproven={action.unproven}
                    unprovenPath={`${path}.domains.${index}.actions.${row}.unproven`}
                  />
                </span>
                <span {...shownAt(`${path}.domains.${index}.actions.${row}.action`)}>{action.action}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
