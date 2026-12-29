import { postJson, serverReading, serverRequest } from '../../shell/served/server-request';
import type { MessageKey } from '../../../i18n/catalogs';
import type { Translate } from '../../../i18n/translate';
import { embedJsonInScript } from '../../../support/script-json';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { HistoryScreen } from '../shared/history/HistoryScreen';
import { HubPanel } from '../shared/hub/HubPanel';
import { runWordsOf, type BackfillStatus } from './console/run-console-view';
import { usePageContext } from '../../shell/start/page-context';
import { runProgressTextOf } from './console/run-progress-view';
import { BackfillOffer } from './backfill/BackfillOffer';
import { backfillAfter, BACKFILL_OFFERED, type BackfillEvent } from './backfill/backfill-state';
import { copyText } from './console/copy-text';
import { ForgetQuestion, ProjectHeader } from './header/ProjectHeader';
import { ProjectGlance } from './glance/ProjectGlance';
import type { ProjectPageView } from './project-page-view';
import { ProjectReports } from './glance/ProjectTiles';
import { consoleAfter, consoleAtLoad, type ConsoleContext, type ConsoleEvent, type CopyButton, type RunConsole } from './console/run-console-state';
import { RunView } from './console/RunView';
import { followRun, requestRun } from './console/run-client';

const FORGET_ADDRESS = '/__semantic-cucumber/projects/forget';
const COPIED_FOR_MS = 1500;
const TICK_MS = 1000;
const BACKFILL_FOLLOWED_EVERY_MS = 1000;
const BACKFILL_RETRIED_AFTER_MS = 2000;

type ShownDesk = HTMLElement & { shownView?: unknown };

/**
 * The desk of a project's page: its head, its last run at a glance, its tiles; a run started or joined followed in its
 * console; its History panel. What the page shows is told to the desk (`shownView`), for its guard.
 */
export function ProjectHomeScreen({ view }: { readonly view: ProjectPageView }) {
  const { translateKey, place } = usePageContext();
  const { home, page } = view;
  const context = useRef<ConsoleContext | null>(null);
  if (context.current === null) {
    const coreTranslate = translateKey as Translate<MessageKey>;
    context.current = { words: runWordsOf(coreTranslate), progressWords: runProgressTextOf(coreTranslate), logAddress: page.runLog };
  }
  const [run, setRun] = useState<RunConsole>(consoleAtLoad);
  const [backfill, setBackfill] = useState(BACKFILL_OFFERED);
  const [forget, setForget] = useState({ served: false, open: false, failed: false });
  const latest = useRef(run);
  latest.current = run;
  const shown = useRef({ ...home, live: { ...run.live, backfill: backfill.said } });

  const dispatch = (event: ConsoleEvent) => setRun((state) => consoleAfter(state, event, Date.now(), context.current!));
  const onBackfill = (event: BackfillEvent) => setBackfill((state) => backfillAfter(state, event, context.current!.words));
  const follow = () => followRun(page.runStream, dispatch, () => latest.current.running);
  const startRun = () => {
    if (latest.current.running || home.runTile === null) return;
    dispatch({ kind: 'enter' });
    void requestRun(page.run, { follow, notStarted: (because) => dispatch({ kind: 'notStarted', because }) });
  };
  const copy = (button: CopyButton, text: string) =>
    copyText(text, () => {
      const restore = latest.current.copies[button].path;
      dispatch({ kind: 'copied', button });
      setTimeout(() => dispatch({ kind: 'uncopied', button, path: restore }), COPIED_FOR_MS);
    });

  useLayoutEffect(() => {
    const desk = document.getElementById('desk') as ShownDesk | null;
    shown.current = { ...home, live: { ...run.live, backfill: backfill.said } };
    if (desk) desk.shownView = shown.current;
    if (backfill.reload) location.reload();
  });

  useLayoutEffect(() => {
    // Begun once taken over, not within: a state changed while Preact hydrates, rendering synchronously, mounts the screen twice.
    queueMicrotask(() => {
      if (place.served) setForget((state) => ({ ...state, served: true }));
      if (page.runningAtLoad) {
        dispatch({ kind: 'enter' });
        follow();
      }
      if (home.backfill !== null && page.backfill !== null) followBackfillAtLoad(page.backfill, onBackfill);
    });
  }, []);

  useLayoutEffect(() => {
    if (!run.progress.ticking) return undefined;
    const timer = setInterval(() => dispatch({ kind: 'tick' }), TICK_MS);
    return () => clearInterval(timer);
  }, [run.progress.ticking]);

  useLayoutEffect(() => {
    if (!backfill.following || page.backfill === null) return undefined;
    const timer = setTimeout(() => askBackfill(page.backfill!, onBackfill), BACKFILL_FOLLOWED_EVERY_MS);
    return () => clearTimeout(timer);
  }, [backfill]);

  return (
    <>
      <ProjectHeader
        header={home.header}
        forgetShown={forget.served}
        onForget={() => {
          setForget((state) => ({ ...state, open: true }));
          document.getElementById('forgetNo')?.focus();
        }}
      />
      {home.forget !== null && page.forgetId !== null && (
        <ForgetQuestion
          question={home.forget}
          open={forget.open}
          failed={forget.failed}
          onNo={() => {
            setForget((state) => ({ ...state, open: false }));
            document.getElementById('forgetProject')?.focus();
          }}
          onYes={() => forgetProject(page.forgetId!, () => setForget((state) => ({ ...state, failed: true })))}
        />
      )}
      {view.hub !== null && <HubPanel view={view.hub} />}
      {home.glance !== null && <ProjectGlance glance={home.glance} hidden={run.focused} />}
      {home.backfill !== null && (
        <BackfillOffer
          offer={home.backfill}
          state={backfill}
          onAsk={() => {
            onBackfill({ kind: 'ask' });
            const followed = () => askBackfill(page.backfill!, onBackfill);
            void serverRequest(page.backfill!, { method: 'POST' }).then(followed, followed);
          }}
        />
      )}
      <ProjectReports home={home} hidden={run.focused} onRun={startRun} />
      <RunView
        runView={home.runView}
        run={run}
        gestures={{
          onStop: () => void serverRequest(page.stop, { method: 'POST' }),
          onRelaunch: startRun,
          onBack: () => {
            location.href = page.home;
          },
          onCopy: copy,
        }}
      />
      {view.history !== null && (
        <section class="history" id="history" hidden>
          <HistoryScreen view={view.history} />
        </section>
      )}
      <script type="application/json" data-view="" id="projectHomeView" dangerouslySetInnerHTML={{ __html: embedJsonInScript(view) }} />
    </>
  );
}

/** A rebuilding started before this page was opened is followed, not offered again. */
function followBackfillAtLoad(address: string, onBackfill: (event: BackfillEvent) => void): void {
  serverReading(address)
    .then((response) => response.json() as Promise<BackfillStatus>)
    .then(
      (status) => {
        if (status.state === 'running') askBackfill(address, onBackfill);
      },
      () => undefined,
    );
}

const BACKFILL_NOT_FOLLOWED: BackfillStatus = { state: 'idle' };

function askBackfill(address: string, onBackfill: (event: BackfillEvent) => void): void {
  serverReading(address)
    // Without a right, no later question would be answered either.
    .then((response) => (response.status === 401 ? BACKFILL_NOT_FOLLOWED : (response.json() as Promise<BackfillStatus>)))
    .then(
      (status) => onBackfill({ kind: 'status', status }),
      () => setTimeout(() => askBackfill(address, onBackfill), BACKFILL_RETRIED_AFTER_MS),
    );
}

/** Once forgotten, the page has no project left to show and leads to the server's home. */
function forgetProject(id: string, onFailure: () => void): void {
  postJson(FORGET_ADDRESS, { id })
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      location.href = '/';
    })
    .catch(onFailure);
}
