import { useState } from 'preact/hooks';
import type { FrontActionCardScreen, FrontActionsScreen } from './front-home-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { withToken } from './front-class-tokens';
import { MoreAbout } from './MoreAbout';

/** The pages to strengthen, the back's coverage by domain for a front: a card each, unfolded on its actions. */
export function FrontActions({ actions, onPage }: { readonly actions: FrontActionsScreen; readonly onPage: (route: string) => void }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="fh-h" id="fhActions" {...shownAt('actions.title')}>
        {translate(actions.title)}
        {actions.count !== null && (
          <span class="n" {...shownAt('actions.count')}>
            {actions.count}
          </span>
        )}
      </div>
      <p class="fh-sub" {...shownAt('actions.sub')}>
        {translate(actions.sub)}
      </p>
      <MoreAbout more={actions.more} path="actions.more" />
      {actions.notes.map((note, index) => (
        <p class="fh-acts-note" {...shownAt(`actions.notes.${index}`)} dangerouslySetInnerHTML={{ __html: translate(note) }} />
      ))}
      {actions.none === null ? (
        <ActionCards actions={actions} onPage={onPage} />
      ) : (
        <p class="fh-sub" {...shownAt('actions.none')}>
          {translate(actions.none!)}
        </p>
      )}
    </>
  );
}

function ActionCards({ actions, onPage }: { readonly actions: FrontActionsScreen; readonly onPage: (route: string) => void }) {
  const { translate } = usePageContext();
  const [classes, setClasses] = useState<readonly (readonly string[])[]>(() =>
    actions.cards.map((card) => (card.hidden ? ['home-uncov-card', 'home-hidden'] : ['home-uncov-card'])),
  );
  const [expanded, setExpanded] = useState<number | null>(null);
  const [allShown, setAllShown] = useState(false);
  const unfold = (index: number) => {
    const willExpand = expanded !== index;
    setClasses((before) =>
      before.map((tokens, at) => {
        const folded = withToken(withToken(tokens, 'expanded', false), 'narrow', false);
        return willExpand && at === index ? withToken(withToken(folded, 'expanded', true), 'narrow', actions.cards[at]!.narrow) : folded;
      }),
    );
    setExpanded(willExpand ? index : null);
  };
  const seeAll = () => {
    const showing = !allShown;
    setClasses((before) => before.map((tokens, at) => (actions.cards[at]!.hidden ? withToken(tokens, 'home-hidden', !showing) : tokens)));
    setAllShown(showing);
  };
  const seeAllShown = allShown ? 'actions.seeAll.less' : 'actions.seeAll.more';
  return (
    <>
      <div class={`home-uncov-grid fh-pages${expanded !== null ? ' has-expanded' : ''}`} id="fhActGrid">
        {actions.cards.map((card, index) => (
          <div class={classes[index]!.join(' ')} data-i={index} onClick={() => unfold(index)}>
            {expanded === index ? (
              <OpenCard card={card} path={`actions.cards.${index}`} onPage={onPage} />
            ) : (
              <CardFace card={card} path={`actions.cards.${index}`} />
            )}
          </div>
        ))}
      </div>
      {actions.seeAll && (
        <button type="button" class="home-more" id="fhActMore" {...shownAt(seeAllShown)} onClick={seeAll}>
          {translate(allShown ? actions.seeAll.less : actions.seeAll.more)}
        </button>
      )}
    </>
  );
}

function CardFace({ card, path }: { readonly card: FrontActionCardScreen; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="home-uncov-name" {...shownAt(`${path}.name`)}>
        {translate(card.name)}
      </div>
      <div class="fh-page-s" {...shownAt(`${path}.untouched`)} dangerouslySetInnerHTML={{ __html: translate(card.untouched) }} />
      <div class="fh-bar-row">
        <span class="fh-bar">
          <i style={`width:${card.bar.percent}%`}></i>
        </span>
        <span class="fh-bar-l" {...(card.bar.breakdown ? { title: translate(card.bar.breakdown), 'data-shown-title': `${path}.bar.breakdown` } : {})} {...shownAt(`${path}.bar.label`)}>
          {translate(card.bar.label)}
        </span>
      </div>
    </>
  );
}

/** A page unfolded: its actions, touched or not, and where to see them on the page. */
function OpenCard({ card, path, onPage }: { readonly card: FrontActionCardScreen; readonly path: string; readonly onPage: (route: string) => void }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="home-uncov-head">
        <CardFace card={card} path={path} />
      </div>
      <ul class="home-uncov-routes fh-act-l">
        {card.actions.map((action, at) => (
          <li class={action.touched ? 'done' : ''}>
            <span class="m">{action.touched ? '✓' : '○'}</span>
            <span {...shownAt(`${path}.actions.${at}.label`)}>{translate(action.label)}</span>
          </li>
        ))}
      </ul>
      {card.seenOnlyDisabled && (
        <div class="fh-act-apart">
          <span
            title={card.seenOnlyDisabled.hint && translate(card.seenOnlyDisabled.hint)}
            {...(card.seenOnlyDisabled.hint ? { 'data-shown-title': `${path}.seenOnlyDisabled.hint` } : {})}
            {...shownAt(`${path}.seenOnlyDisabled.label`)}
            dangerouslySetInnerHTML={{ __html: translate(card.seenOnlyDisabled.label) }}
          />
          <ul class="home-uncov-routes fh-act-l">
            {card.seenOnlyDisabled.actions.map((action, at) => (
              <li>
                <span class="m">–</span>
                <span {...shownAt(`${path}.seenOnlyDisabled.actions.${at}`)}>{translate(action)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div class="home-uncov-hint" {...(card.fold ? shownAt(`${path}.fold`) : {})}>
        {card.fold ? (
          translate(card.fold)
        ) : (
          <a
            class="fh-act-go"
            data-route={card.route}
            {...shownAt(`${path}.seeOnPage`)}
            onClick={(event) => {
              event.stopPropagation();
              onPage(card.route);
            }}
          >
            {translate(card.seeOnPage!)}
          </a>
        )}
      </div>
    </>
  );
}
