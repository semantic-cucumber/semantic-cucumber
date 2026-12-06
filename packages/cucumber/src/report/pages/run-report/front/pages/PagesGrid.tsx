import type { CaptionScreen, FrontPagesGridScreen, GridCardScreen } from './front-pages-view';
import { ReserveNote } from '../ReserveNote';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { Text } from '../../../../ui/components/Text';
import type { FrontPageLinks } from './page-links';
import { ActionCounts } from './ActionCounts';

/** The grid of the Pages: each section of pages, by who may see them, a card for each page. */
export function PagesGrid({ screen, onPage }: { readonly screen: FrontPagesGridScreen; readonly onPage: (index: number) => void }) {
  const { translate } = usePageContext();
  return (
    <>
      <div class="view-head">
        <div>
          <h2 class="view-title" {...shownAt('title')}>
            {translate(screen.title)}
          </h2>
          <p class="view-lede" {...shownAt('lede')}>
            {translate(screen.lede)}
          </p>
          <ReserveNote reserve={screen.reserve} path="reserve" />
        </div>
      </div>
      {screen.sections.map((section, at) =>
        section.cards.length ? (
          <section class={`fp-section fp-section-${section.kind}`}>
            <h2 class="fp-section-h" {...shownAt(`sections.${at}.title`)}>
              {translate(section.title)}
              <span class="n" {...shownAt(`sections.${at}.count`)}>
                {section.count}
              </span>
            </h2>
            <p class="fp-section-sub" {...shownAt(`sections.${at}.hint`)}>
              {translate(section.hint!)}
            </p>
            <div class="fp-grid">
              {section.cards.map((card, cardAt) => (
                <PageCard card={card} path={`sections.${at}.cards.${cardAt}`} onClick={() => onPage(card.index)} />
              ))}
            </div>
          </section>
        ) : (
          <section class={`fp-section fp-section-empty fp-section-${section.kind}`}>
            <h2 class="fp-section-h" {...shownAt(`sections.${at}.title`)}>
              {translate(section.title)}
            </h2>
            <p class="fp-section-sub" {...shownAt(`sections.${at}.empty`)}>
              {translate(section.empty!)}
            </p>
          </section>
        ),
      )}
    </>
  );
}

/** A page's title and route, with the badge of the refusal it answers. */
export function PageTitle({
  title,
  badge,
  route,
  path,
  heading: Heading,
}: {
  readonly title: string;
  readonly badge: string | null;
  readonly route: string;
  readonly path: (field: string) => string;
  readonly heading: 'h2' | 'h3';
}) {
  return (
    <>
      <Heading {...shownAt(path('title'))}>
        {title}
        {badge !== null && (
          <span class="fp-role" {...shownAt(path('badge'))}>
            {badge}
          </span>
        )}
      </Heading>
      <div class="fp-route" {...shownAt(path('route'))}>
        {route}
      </div>
    </>
  );
}

function PageCard({ card, path, onClick }: { readonly card: GridCardScreen; readonly path: string; readonly onClick: () => void }) {
  const head = (
    <div class="fp-card-title">
      <PageTitle title={card.title} badge={card.badge} route={card.route} path={(field) => `${path}.${field}`} heading="h3" />
    </div>
  );
  if (card.declaredElements)
    return (
      <article class="fp-card fp-card-declared" data-i={card.index} onClick={onClick}>
        {head}
        <div class="fp-foot">
          <div class="fp-stats">
            <Text said={card.declaredElements} path={`${path}.declaredElements`} markup />
          </div>
        </div>
      </article>
    );
  return (
    <article class="fp-card" data-i={card.index} onClick={onClick}>
      {head}
      <div class="fp-shot"></div>
      {card.caption && <CaptureCaption caption={card.caption} path={`${path}.caption`} />}
      <div class="fp-foot">
        {card.refusals && <PageRefusals refusals={card.refusals} path={`${path}.refusals`} />}
        <PageSeenBy card={card} path={path} />
        <div class="fp-stats">
          <Text said={card.scenarios!} path={`${path}.scenarios`} markup />
          <Text said={card.apis!} path={`${path}.apis`} markup />
          <ActionCounts lines={card.actions} path={`${path}.actions`} />
        </div>
      </div>
    </article>
  );
}

function PageRefusals({ refusals, path }: { readonly refusals: NonNullable<GridCardScreen['refusals']>; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <div class="fp-access fp-refusals">
      <span class="fp-lbl" {...shownAt(`${path}.label`)}>
        {translate(refusals.label)}
      </span>
      {refusals.items.map((refusal, at) => (
        <span class="fp-refusal" {...shownAt(`${path}.items.${at}`)}>
          {translate(refusal)}
        </span>
      ))}
    </div>
  );
}

function PageSeenBy({ card, path }: { readonly card: GridCardScreen; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <div class="fp-access">
      <span class="fp-lbl" {...shownAt(`${path}.seenBy`)}>
        {translate(card.seenBy!)}
      </span>
      {card.actors.length ? (
        card.actors.map((actor, at) => (
          <span class="fs-actor" {...shownAt(`${path}.actors.${at}`)}>
            {actor}
          </span>
        ))
      ) : (
        <span class="fp-el-desc" {...shownAt(`${path}.noScenario`)}>
          {translate(card.noScenario!)}
        </span>
      )}
    </div>
  );
}

/** Where a capture comes from; the page opens its scenario's replay on that frame when it is clicked. */
export function CaptureCaption({ caption, path }: { readonly caption: CaptionScreen; readonly path: string }) {
  const { translate, actions } = usePageContext();
  const openReplay = (event: Event) => {
    event.stopPropagation();
    (actions as FrontPageLinks).openCaptureReplay?.(caption.scenario, caption.frame);
  };
  return (
    <button
      type="button"
      class={`fp-origin${caption.failed ? ' failed' : ''}`}
      data-scenario={caption.scenario}
      data-frame={caption.frame}
      title={translate(caption.title)}
      data-shown-title={`${path}.title`}
      {...shownAt(`${path}.when`)}
      onClick={openReplay}
    >
      <span class="fp-origin-scn" {...shownAt(`${path}.name`)}>
        {caption.name}
      </span>
      {` · ${translate(caption.when)}${caption.failedLabel ? ' · ' : ''}`}
      {caption.failedLabel && <b {...shownAt(`${path}.failedLabel`)}>{translate(caption.failedLabel)}</b>}
    </button>
  );
}
