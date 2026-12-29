import { postJson, postJsonUnasked } from '../../../shell/served/server-request';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { HubOwner } from '../../../../workspace/sharing/hub-state';
import { useCommand } from '../../../shell/navigation/page-link';
import { usePageContext } from '../../../shell/start/page-context';
import {
  ciGuideHref,
  exchangeShownOf,
  firstHubStepOf,
  hubNewsShownOf,
  hubWordsTranslated,
  urlCheckOf,
  writtenFilesOf,
  type ExchangeAnswer,
  type HubNewsShown,
  type HubPanelView,
} from './hub-view';
import { HubOffer, HubRepositoryLine, HubToDo } from './HubBanner';
import { HubDialog, type HubBody, type HubDialogState } from './HubDialog';

// A glance first, the rest on demand: an application of ten services would otherwise push the page down.
const NEWS_LINES_SHOWN = 4;

const NOTHING_ANSWERED: HubDialogState = {
  body: null,
  kind: 'project',
  kindChosen: false,
  tool: 'gitlab',
  toolChosen: false,
  check: null,
  checking: false,
  written: null,
  url: '',
  pages: false,
  exchange: null,
  closable: true,
  invited: false,
};

function remembered(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'local';
  } catch {
    return false;
  }
}

function remember(key: string): void {
  try {
    localStorage.setItem(key, 'local');
  } catch {
    // A browser that keeps nothing declines for this page only.
  }
}

/**
 * Under the title of an application, or of a project of none: the offer to share its results while no
 * repository is associated, the repository and its last publication once one is; then the guided procedure both open.
 * Shown only where a server can write — a page opened as a file, or published, has none. A part of a page's screen,
 * not a screen: the page that shows it takes it over.
 */
export function HubPanel({ view }: { readonly view: HubPanelView }) {
  const { translate, place } = usePageContext();
  const { screen, data } = view;
  const words = useMemo(() => hubWordsTranslated(data.words, translate), [view]);
  const guide = ciGuideHref(data.owner);
  const dialog = useRef<HTMLDialogElement & { shownView?: unknown }>(null);
  const joiningField = useRef<HTMLInputElement>(null);
  const urlField = useRef<HTMLInputElement>(null);
  const owner = useRef<HubOwner>(data.owner);
  const joining = useRef('');
  const pagesChosen = useRef(false);
  const [served, setServed] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [news, setNews] = useState<HubNewsShown | null>(null);
  const [newsFolded, setNewsFolded] = useState(true);
  const [state, setState] = useState<HubDialogState>(NOTHING_ANSWERED);
  const change = (changed: Partial<HubDialogState>) => setState((before) => ({ ...before, ...changed }));

  const send = (path: string, body: unknown, done: (ok: boolean, answer: ExchangeAnswer) => void, post = postJson) => {
    post(data.address + path, body)
      .then((response) => response.json().then((answer: ExchangeAnswer) => ({ ok: response.ok, answer })))
      .then((result) => done(result.ok, result.answer))
      .catch(() => done(false, { said: words.failed }));
  };
  const show = (body: HubBody) => {
    change({ body });
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  };
  const exchange = (path: string, kind: 'publish' | 'fetch', done?: () => void, asked: object = {}) => {
    change({ exchange: exchangeShownOf(kind, null, data.url, words), closable: false });
    show('hubDone');
    send(path, { owner: owner.current, ...asked }, (ok, answer) => {
      if (ok && done) done();
      change({ exchange: exchangeShownOf(kind, { ok, answer }, data.url, words), closable: true });
    });
  };
  const publish = (asked: object) => exchange('/publish', 'publish', () => change({ invited: true }), asked);
  const fetchNews = () => exchange('/fetch', 'fetch');
  // The repository written in the files of the services that lack it: the association already decided, without its
  // procedure; the wait and the files written shown as an association shows them.
  const declare = () => {
    change({ exchange: exchangeShownOf('declare', null, data.url, words), invited: false, closable: false });
    show('hubDone');
    send('', { owner: owner.current, url: data.url }, (ok, answer) =>
      change({ exchange: exchangeShownOf('declare', { ok, answer }, data.url, words), closable: true }),
    );
  };

  // Lent to the page: the guide's page asks the repository through the panel's exchanges.
  useCommand('hubSend', (path: string, body: unknown, done: (ok: boolean, answer: ExchangeAnswer) => void) => {
    if (place.served) send(path, body, done);
  });
  useCommand('hubData', () => ({ ...data, words }));
  useLayoutEffect(() => {
    if (!place.served) return;
    setServed(true);
    setDeclined(remembered(data.dismissKey));
    // Asked once the page shows: reading the repository's head takes a second, the page does not wait for it.
    if (screen.line !== null)
      send('/news', { owner: data.owner }, (ok, answer) => setNews(newsShownOf(ok, answer, words)), postJsonUnasked);
  }, []);
  // Delegated: the guide's page draws buttons of its own that publish and fetch.
  useEffect(() => {
    if (!served) return undefined;
    const delegated = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest) return;
      // The step that shows the choice sends it: from anywhere else, the repository's own holds.
      if (target.closest('[data-hub-publish]')) publish(target.closest('#hubSaved') ? { pages: pagesChosen.current } : {});
      else if (target.closest('[data-hub-fetch]')) fetchNews();
    };
    document.addEventListener('click', delegated);
    return () => document.removeEventListener('click', delegated);
  }, [served]);
  useLayoutEffect(() => {
    if (served && dialog.current)
      dialog.current.shownView = {
        ...screen,
        ...(news === null ? {} : { news }),
        ...(state.check === null ? {} : { check: state.check }),
        ...(state.written === null ? {} : { written: state.written }),
        ...(state.exchange === null ? {} : { exchange: state.exchange }),
      };
  });

  const gestures = {
    close: () => {
      dialog.current?.close();
      if (state.body === 'hubDone' || state.body === 'hubSaved') location.reload();
    },
    choosePages: (pages: boolean) => {
      pagesChosen.current = pages;
      change({ pages });
    },
    chooseKind: (kind: 'project' | 'application') => change({ kind, kindChosen: true }),
    next: () => {
      const application = state.kind === 'application';
      joining.current = application ? (joiningField.current?.value ?? '').trim() : '';
      if (application && !joining.current) {
        joiningField.current?.focus();
        return;
      }
      change({ body: 'hubCreate' });
    },
    chooseTool: (tool: 'gitlab' | 'github') => change({ tool, toolChosen: true }),
    save: () => {
      const url = (urlField.current?.value ?? '').trim();
      const target = joining.current
        ? { kind: 'project' as const, id: data.owner.kind === 'project' ? data.owner.id : '', joining: joining.current }
        : owner.current;
      change({ check: urlCheckOf(null, words), checking: true });
      send('', { owner: target, url }, (ok, answer) => {
        const check = urlCheckOf({ ok, answer }, words);
        if (check) {
          change({ check, checking: false });
          return;
        }
        if (joining.current) owner.current = { kind: 'application', name: joining.current };
        joining.current = '';
        gestures.choosePages(answer.publishesPages === true);
        change({ checking: false, written: writtenFilesOf(url, answer.written || [], words), url, body: 'hubSaved' });
      });
    },
  };
  const open = () => {
    joining.current = '';
    show(firstHubStepOf(data.lone, screen.line !== null));
  };
  return (
    <>
      {screen.offer !== null ? (
        <HubOffer
          offer={screen.offer}
          hidden={!served || declined}
          onLater={() => {
            setDeclined(true);
            remember(data.dismissKey);
          }}
          onOpen={open}
        />
      ) : screen.line !== null ? (
        <>
          <HubRepositoryLine line={screen.line} guide={guide} hidden={!served} onOpen={open} onDeclare={declare} />
          {screen.todo === null ? null : (
            <HubToDo todo={screen.todo} hidden={!served || (screen.todo.pending === null && news === null)} news={news} newsFolded={newsFolded} onFold={() => setNewsFolded(!newsFolded)} />
          )}
        </>
      ) : null}
      <HubDialog screen={screen} guide={guide} state={state} gestures={gestures} dialog={dialog} joining={joiningField} url={urlField} />
    </>
  );
}

function newsShownOf(ok: boolean, answer: ExchangeAnswer, words: ReturnType<typeof hubWordsTranslated>): HubNewsShown | null {
  return hubNewsShownOf(ok, answer as Parameters<typeof hubNewsShownOf>[1], NEWS_LINES_SHOWN, words.news);
}
