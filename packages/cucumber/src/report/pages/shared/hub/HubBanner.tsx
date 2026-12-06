import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { HubNewsShown, HubScreen } from './hub-view';
import { GuideLink } from './GuideLink';

function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </svg>
  );
}

/** The offer to share the results while no repository is associated; hidden once the reader declined it. */
export function HubOffer(props: {
  readonly offer: NonNullable<HubScreen['offer']>;
  readonly hidden: boolean;
  readonly onLater: () => void;
  readonly onOpen: () => void;
}) {
  const { translate } = usePageContext();
  const { offer } = props;
  return (
    <aside class="hub-offer" id="hubOffer" hidden={props.hidden}>
      <span class="hub-icon" aria-hidden="true">
        <UploadIcon />
      </span>
      <h2 {...shownAt('offer.title')}>{translate(offer.title)}</h2>
      <p {...shownAt('offer.said')}>{translate(offer.said)}</p>
      <p class="hub-later" {...shownAt('offer.ci')}>
        {translate(offer.ci)}
      </p>
      <div class="hub-actions">
        <button class="btn btn-quiet" type="button" id="hubLater" {...shownAt('offer.later')} onClick={props.onLater}>
          {translate(offer.later)}
        </button>
        <button class="btn primary" type="button" data-hub-open="" {...shownAt('offer.create')} onClick={props.onOpen}>
          {translate(offer.create)}
        </button>
      </div>
    </aside>
  );
}

/**
 * The repository associated, on two rows: which one, to change; then what this machine exchanged with it, and the
 * publication when something is left. Fetching is offered apart, when the repository holds news.
 */
export function HubRepositoryLine(props: {
  readonly line: NonNullable<HubScreen['line']>;
  readonly guide: string;
  readonly hidden: boolean;
  readonly onOpen: () => void;
  readonly onDeclare: () => void;
}) {
  const { translate } = usePageContext();
  const { line } = props;
  const state = ['line.published', ...(line.fetched === null ? [] : ['line.fetched']), ...(line.upToDate === null ? [] : ['line.upToDate'])].join(' ');
  return (
    <div class="hub-line" id="hubLine" hidden={props.hidden}>
      <div class="hub-line-row" {...shownAt('line.shared')}>
        <span class="hub-dot" aria-hidden="true"></span>
        {`${translate(line.shared)} `}
        <code {...shownAt('line.url')}>{line.url}</code>
        <button class="btn btn-quiet" type="button" data-hub-open="" {...shownAt('line.change')} onClick={props.onOpen}>
          {translate(line.change)}
        </button>
        <GuideLink href={props.guide} classes="btn btn-quiet" said={translate(line.guide)} path="line.guide" />
      </div>
      <div class="hub-line-row hub-line-state" {...shownAt(state)}>
        {`${translate(line.published)}${line.fetched === null ? '' : ` · ${translate(line.fetched)}`}${line.upToDate === null ? '' : ` · ${translate(line.upToDate)}`}`}
        {line.warning === null ? null : line.warning.reassociate === null ? (
          <span class="hub-warn" {...shownAt('line.warning.said')}>
            {translate(line.warning.said)}
          </span>
        ) : (
          <span class="hub-warn">
            <span {...shownAt('line.warning.said')}>{translate(line.warning.said)}</span>
            <button class="btn btn-quiet" type="button" data-hub-declare="" {...shownAt('line.warning.reassociate')} onClick={props.onDeclare}>
              {translate(line.warning.reassociate)}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/** The cases the repository brings, project by project: a glance first, the rest on demand. */
function NewsCases(props: { readonly news: HubNewsShown; readonly folded: boolean; readonly onFold: () => void }) {
  const { news, folded } = props;
  const told = news.lines.filter((line) => 'said' in line).length;
  return (
    <>
      <dl class="hub-news-cases" id="hubNewsCases" hidden={told === 0}>
        {news.lines.map((line, at) =>
          'said' in line ? (
            <dd
              data-shown={`news.lines.${at}.said`}
              class={line.down ? 'down' : undefined}
              data-news-folded={line.folded ? 'yes' : 'no'}
              hidden={news.more !== null && line.folded && folded}
            >
              {line.said}
            </dd>
          ) : (
            <dt
              data-shown={`news.lines.${at}.name`}
              data-news-folded={line.folded === undefined ? undefined : line.folded ? 'yes' : 'no'}
              hidden={news.more !== null && line.folded === true && folded}
            >
              {line.name}
            </dt>
          ),
        )}
      </dl>
      <button
        class="hub-news-more"
        type="button"
        id="hubNewsMore"
        hidden={news.more === null}
        {...(news.more === null ? {} : { 'data-shown': folded ? 'news.more' : 'news.less', 'aria-expanded': folded ? 'false' : 'true' })}
        onClick={props.onFold}
      >
        {news.more === null ? '' : folded ? news.more : news.less}
      </button>
    </>
  );
}

/**
 * What asks for a gesture, each reason beside its button: the news of the repository, filled in once the page asked
 * for them, then what is left to publish. The publication is offered only when something is left — a button that
 * mostly answers « nothing new » teaches to ignore it —, and a run of a modified tree only says to commit first.
 */
export function HubToDo(props: {
  readonly todo: NonNullable<HubScreen['todo']>;
  readonly hidden: boolean;
  readonly news: HubNewsShown | null;
  readonly newsFolded: boolean;
  readonly onFold: () => void;
}) {
  const { translate } = usePageContext();
  const { todo, news } = props;
  const waiting = todo.pending;
  return (
    <div class="hub-todo" id="hubToDo" hidden={props.hidden}>
      <div class="hub-todo-item" id="hubNews" hidden={news === null}>
        <div class="hub-news">
          <span id="hubNewsText" {...(news === null ? {} : shownAt('news.text'))}>
            {news?.text ?? ''}
          </span>
          {news === null ? (
            <>
              <dl class="hub-news-cases" id="hubNewsCases" hidden></dl>
              <button class="hub-news-more" type="button" id="hubNewsMore" hidden></button>
            </>
          ) : (
            <NewsCases news={news} folded={props.newsFolded} onFold={props.onFold} />
          )}
        </div>
        <button class="btn primary" type="button" data-hub-fetch="" {...shownAt('todo.fetch')}>
          {translate(todo.fetch)}
        </button>
      </div>
      {waiting === null ? null : (
        <div class="hub-todo-item" id="hubPending">
          <span {...shownAt('todo.pending.said')}>{translate(waiting.said)}</span>
          {waiting.publish === null ? null : (
            <button class="btn primary" type="button" data-hub-publish="" {...shownAt('todo.pending.publish')}>
              {translate(waiting.publish)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
