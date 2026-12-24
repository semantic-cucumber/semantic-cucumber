import type { RefObject } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DetailModal } from '../../frame/DetailModal';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { useCommand } from '../../../../shell/navigation/page-link';
import { useHomeActions } from '../../back/home/home-actions';
import { bringIntoView, goToTrack } from '../../back/home/guidance/track-destinations';
import { useOpenSheet } from '../../back/explorer/screens/use-cases/sheet/open-sheet';
import { useFrontOpeners } from '../../front/front-openers';
import { frontCapturesOf, type ElementShot } from '../../front/captures';
import { usePageContext } from '../../../../shell/start/page-context';
import { GUIDANCE_CLOSED_EVENT, OPEN_GUIDANCE_COMMAND } from './open-guidance';
import { guidanceSheetOf, isFrontCard } from './guidance-sheet';
import { GuidanceSheet } from './GuidanceSheet';
import type { GuidanceDestination, GuidanceTarget } from './guidance-sheet-view';

// A thumbnail holds the element alone: a wider margin would shrink an icon past reading.
const SHOT_MARGIN = 4;

/** The sheet of a card of the home, computed from the model the page holds when the card is opened. */
export function GuidanceSheetScreen({ view: model }: { readonly view: ReportModel }) {
  const frame = useRef<HTMLElement>(null);
  const [card, draw] = useState<string | null>(null);
  const sheet = useMemo(() => (card === null ? undefined : guidanceSheetOf(model, card)), [model, card]);
  const openers = useFrontOpeners();
  const mountShot = useShotMounter(model);
  const home = useHomeActions();
  const openUseCase = useOpenSheet();
  const dialog = () => frame.current?.parentElement as HTMLDialogElement | null | undefined;
  const close = () => dialog()?.close();

  useCommand(OPEN_GUIDANCE_COMMAND, (opened: string) => {
    draw(opened);
    const shown = dialog();
    if (shown && !shown.open) shown.showModal();
  });

  useLayoutEffect(() => {
    const shown = dialog();
    if (shown && sheet !== undefined) Object.assign(shown, { shownView: sheet });
  }, [sheet]);
  useReadFromItsTop(frame, card);
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown) return undefined;
    const closed = () => document.dispatchEvent(new CustomEvent(GUIDANCE_CLOSED_EVENT));
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) shown.close();
    };
    shown.addEventListener('close', closed);
    shown.addEventListener('click', closeOnBackdrop);
    return () => {
      shown.removeEventListener('close', closed);
      shown.removeEventListener('click', closeOnBackdrop);
    };
  }, []);

  const openItem = (target: GuidanceTarget) => {
    close();
    if (target.kind === 'page') openers.openPage(target.route);
    else if (target.kind === 'useCase') openUseCase(target.name);
    else if (card !== null && isFrontCard(card)) openers.openScenario(target.key, target.way);
    else home.wayReport?.open(target.key, target.way);
  };
  const go = (destination: GuidanceDestination) => {
    close();
    if (destination.kind === 'section') bringIntoView(destination.id);
    else if (destination.kind === 'incomplete') home.openIncomplete?.(destination.problem);
    else goToTrack(destination.track, home);
  };

  return (
    <DetailModal frame={frame} onClose={close} ids={{ close: 'closeGuidance', body: 'guidanceBody' }}>
      {sheet && <GuidanceSheet key={card} sheet={sheet} onItem={openItem} onGo={go} onSheet={draw} mountShot={mountShot} />}
    </DetailModal>
  );
}

// Another sheet takes the place of the one open: read from its top, the button that led to it being gone.
function useReadFromItsTop(frame: RefObject<HTMLElement | null>, card: string | null): void {
  useLayoutEffect(() => {
    const dialog = frame.current?.parentElement;
    if (!dialog || card === null) return;
    for (const scrolled of [dialog, frame.current]) scrolled?.scrollTo?.({ top: 0 });
    if (!dialog.contains(document.activeElement)) frame.current?.querySelector<HTMLElement>('button')?.focus();
  }, [card]);
}

function useShotMounter(model: ReportModel): ((holder: HTMLElement, shot: unknown) => void) | undefined {
  const { translate, translateKey } = usePageContext();
  const captures = useMemo(() => frontCapturesOf(model, { translate, translateKey }), [model, translate, translateKey]);
  return useMemo(() => (captures.shown ? (holder: HTMLElement, shot: unknown) => captures.mountElement(holder, shot as ElementShot, undefined, SHOT_MARGIN) : undefined), [captures]);
}
