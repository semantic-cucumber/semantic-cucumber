import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { HubPanel } from '../shared/hub/HubPanel';
import type { ExchangeAnswer, HubPanelView } from '../shared/hub/hub-view';
import { usePageContext } from '../../shell/start/page-context';
import { shownAt } from '../../ui/text/shown';
import { BadgeMarksContext, GuideDiagram } from './diagram/GuideDiagram';
import { GuideLiveContext, TroubleLiveContext, type Diagnosis, type GuideLive, type TroubleLive } from './trouble/guide-live';
import { GuideSteps } from './steps/GuideSteps';
import { GuideTrouble } from './trouble/GuideTrouble';
import type { CiGuideScreenView, GuideStepView } from './ci-guide-view';

/** The guide's page as one screen: the guide, and the panel of the repository it feeds. */
export interface CiGuideView {
  readonly page: CiGuideScreenView;
  readonly hub: HubPanelView;
}

type Send = (path: string, body: unknown, done: (ok: boolean, answer: ExchangeAnswer & Record<string, unknown>) => void) => void;

const NEWS_EVERY_MS = 20_000;

function storedTick(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'done';
  } catch {
    return false;
  }
}

function storeTick(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? 'done' : '');
  } catch {
    // A browser that keeps nothing forgets the tick with the page.
  }
}

/**
 * The guide to feed the repository from the CI, as a page of its own: it is followed over hours, between
 * GitLab's settings, the editor and a pipeline to wait for. Its steps are read again when the tab comes back: the
 * reader returns from GitLab or from the editor with something done. Its exchanges go through the repository's panel.
 */
export function CiGuideScreen({ view }: { readonly view: CiGuideView }) {
  const { translate, translateKey, place, commands } = usePageContext();
  const { page } = view;
  const { owner, dismissKey } = view.hub.data;
  const [steps, setSteps] = useState(page.steps);
  const [restored, setRestored] = useState(false);
  const [ticks, setTicks] = useState<Readonly<Record<string, boolean>>>({});
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(new Set());
  const [arrived, setArrived] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const [status, setStatus] = useState<{ readonly ok: boolean; readonly said: string } | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ readonly at: number; readonly way: 'trigger' | 'other' } | null>(null);
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [diagnosing, setDiagnosing] = useState<string | null>(null);
  const tickKey = (id: string) => `${dismissKey}.guide.${id}`;
  const send: Send = (path, body, done) => (commands['hubSend'] as Send | undefined)?.(path, body, done);
  const served = place.served;

  const tickable = (step: GuideStepView) => step.tickable;
  const doneOf = (step: GuideStepView): boolean => (restored && tickable(step) ? ticks[step.id] === true : step.done || (step.id === 'wait' && arrived));
  const restoreTicks = (shown: readonly GuideStepView[] | null) =>
    setTicks(Object.fromEntries((shown ?? []).filter(tickable).map((step) => [step.id, storedTick(tickKey(step.id))])));

  const load = () =>
    send('/guide', { owner }, (ok, answer) => {
      if (!ok) {
        setStatus({ ok: false, said: answer.said || translateKey('hub.failed') });
        return;
      }
      if (answer['supported'] !== true) return;
      const read = answer['steps'] as readonly GuideStepView[];
      setSteps(read);
      setWriting(null);
      restoreTicks(read);
    });
  const latestLoad = useRef(load);
  latestLoad.current = load;

  useLayoutEffect(() => {
    if (!served) return;
    restoreTicks(steps);
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!served) return undefined;
    const onVisible = () => {
      if (!document.hidden) latestLoad.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    // The last step waits for the repository's news, which the collect job's push brings; not while the tab is hidden.
    const waits = (page.steps ?? []).some((step) => step.id === 'wait');
    const waiting = waits
      ? setInterval(() => {
          if (document.hidden) return;
          send('/news', { owner }, (ok, answer) => {
            if (!ok || answer['news'] === 'none') return;
            clearInterval(waiting);
            setArrived(true);
          });
        }, NEWS_EVERY_MS)
      : undefined;
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(waiting);
    };
  }, []);

  const live: GuideLive = {
    done: doneOf,
    ticked: (id) => restored && ticks[id] === true,
    flagged,
    arrived,
    writing,
    tick: (id, on) => {
      storeTick(tickKey(id), on);
      setTicks((before) => ({ ...before, [id]: on }));
    },
    write: (root) => {
      setWriting(root);
      send('/wire', { owner, root }, (ok, answer) => {
        if (!ok) setWriting(null);
        setStatus({ ok, said: answer.said || translateKey('hub.failed') });
        latestLoad.current();
      });
    },
  };
  const trouble: TroubleLive = {
    chosen: chosen?.at ?? null,
    way: chosen?.way ?? null,
    diagnosis,
    busy: diagnosing,
    choose: (at, way) => {
      setChosen({ at, way });
      setDiagnosis(null);
    },
    diagnose: (log, busy) => {
      setDiagnosing(busy);
      send('/diagnose', { owner, log }, (ok, answer) => {
        setDiagnosing(null);
        setFlagged(new Set());
        if (!ok) {
          setDiagnosis({ kind: 'refused', said: answer.said || translateKey('hub.failed') });
          return;
        }
        const causes = answer['diagnoses'] as readonly { readonly said: string; readonly step?: string; readonly number?: number }[];
        if (causes.length === 0) {
          setDiagnosis({ kind: 'unknown', said: answer.said ?? '' });
          return;
        }
        setDiagnosis({ kind: 'causes', causes });
        // A step the log proves undone is unticked, and stands out until the next diagnosis.
        const proven = causes.flatMap((cause) => (cause.step === undefined ? [] : [cause.step]));
        const unticked = proven.filter((id) => tickableIds.has(id));
        unticked.forEach((id) => storeTick(tickKey(id), false));
        setTicks((before) => ({ ...before, ...Object.fromEntries(unticked.map((id) => [id, false])) }));
        setFlagged(new Set(proven));
      });
    },
  };
  const shownSteps = steps ?? [];
  const tickableIds = new Set<string>(shownSteps.filter(tickable).map((step) => step.id));
  const doneSteps = useMemo(() => new Set(shownSteps.filter(doneOf).map((step) => step.id)), [shownSteps, ticks, arrived, restored]);
  const pointed = (event: Event, on: boolean) => {
    if (!served) return;
    const step = (event.target as Element).closest?.('[data-guide-step]');
    if (step) setLit(on ? step.getAttribute('data-guide-step') : null);
  };
  return (
    <>
      <header class="desk-head">
        <div class="desk-title">
          <a class="guide-back" href={page.back.href} {...shownAt('back.name')}>
            {`← ${page.back.name}`}
          </a>
          <h1 {...shownAt('title')}>{translate(page.title)}</h1>
        </div>
      </header>
      <HubPanel view={view.hub} />
      <p class="guide-intro" {...shownAt('intro')}>
        {translate(page.intro)}
      </p>
      {page.diagram === null ? null : (
        <BadgeMarksContext.Provider value={{ done: restored ? doneSteps : new Set(), lit }}>
          <GuideDiagram view={page.diagram} />
        </BadgeMarksContext.Provider>
      )}
      <div class="guide-progress" id="guideProgress" hidden={!restored || shownSteps.length === 0}>
        <span class="guide-bar">
          <span
            id="guideBar"
            {...(restored ? { style: { width: `${shownSteps.length === 0 ? 0 : (100 * doneSteps.size) / shownSteps.length}%` } } : {})}
          ></span>
        </span>
        <span id="guideCount">{restored ? translateKey('hub.guide.progress', { count: doneSteps.size, total: shownSteps.length }) : ''}</span>
      </div>
      <p class={status === null ? 'hub-check' : `hub-check ${status.ok ? 'ok' : 'ko'}`} id="guideStatus" role="status" hidden={status === null}>
        {status?.said ?? ''}
      </p>
      <div id="guideBody" onMouseOver={(event) => pointed(event, true)} onMouseOut={(event) => pointed(event, false)}>
        {steps === null ? (
          <p class="hub-warn">{translateKey('hub.guide.unsupported')}</p>
        ) : (
          <GuideLiveContext.Provider value={served ? live : null}>
            <GuideSteps view={steps} />
          </GuideLiveContext.Provider>
        )}
      </div>
      {page.trouble === null ? null : (
        <TroubleLiveContext.Provider value={served ? trouble : null}>
          <GuideTrouble view={page.trouble} />
        </TroubleLiveContext.Provider>
      )}
    </>
  );
}
