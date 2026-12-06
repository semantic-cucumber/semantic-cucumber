import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DetailModal } from '../../../../../frame/DetailModal';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { useAddress, useCommand, type ReportAddress } from '../../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { useCaseSheetShownOf } from './use-case-sheet-view';
import { OPEN_SHEET_COMMAND } from './open-sheet';
import { UseCaseSheet } from './UseCaseSheet';
import { useFrontOpeners } from '../../../../../front/front-openers';
import { FrontUseCaseSheet } from '../../../../../front/use-cases/FrontUseCaseSheet';
import { frontUseCaseSheetOf, isOfTheScreen, type FrontUseCaseSheetScreen } from '../../../../../front/use-cases/front-use-case-sheet';
import type { UseCaseSheetScreen as CallSheet } from './use-case-sheet-view';

type Drawn = { readonly screen: false; readonly sheet: CallSheet } | { readonly screen: true; readonly sheet: FrontUseCaseSheetScreen };

/** A use case of the screen has its own sheet, a use case a request or a message triggers the common one. */
function drawnSheetOf(model: ReportModel, name: string): Drawn | undefined {
  const useCase = model.actions.find((each) => each.name === name);
  if (useCase !== undefined && isOfTheScreen(useCase)) return { screen: true, sheet: frontUseCaseSheetOf(useCase, model) };
  const sheet = useCaseSheetShownOf(model, name);
  return sheet === undefined ? undefined : { screen: false, sheet };
}

/**
 * The sheet of a use case in its dialog, computed from the model the page holds when opened. It is the one dialog with
 * an address: opened from every view, by a link or Back. Closed, it keeps the last sheet drawn, as the page did; each
 * use case's sheet is drawn anew, as the page wrote it: drawn over another, a title it lacks would stay, empty.
 */
export function UseCaseSheetScreen({ view: model }: { readonly view: ReportModel }) {
  const { navigation } = usePageContext();
  const openers = useFrontOpeners();
  const frame = useRef<HTMLElement>(null);
  const opened = useRef<string | null>(null);
  const [drawn, draw] = useState<string | null>(null);
  const sheet = useMemo(() => (drawn === null ? undefined : drawnSheetOf(model, drawn)), [model, drawn]);
  const dialog = () => frame.current?.parentElement as HTMLDialogElement | null | undefined;

  const open = (name: string): boolean => {
    if (!model.actions.some((useCase) => useCase.name === name)) return false;
    draw(name);
    const shown = dialog();
    if (shown && !shown.open) shown.showModal();
    opened.current = name;
    record(true);
    return true;
  };
  const apply = (address: ReportAddress) => {
    if (address.action === undefined) {
      if (dialog()?.open) dialog()?.close();
      return;
    }
    if (!open(address.action)) navigation.miss?.(address.action);
  };
  const record = useAddress(() => (opened.current === null ? {} : { action: opened.current }), apply);
  useCommand(OPEN_SHEET_COMMAND, (name: string) => {
    open(name);
  });

  useLayoutEffect(() => {
    const shown = dialog();
    if (shown && sheet !== undefined) Object.assign(shown, { shownView: sheet.sheet });
  }, [sheet]);
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown) return undefined;
    const forget = () => {
      opened.current = null;
      record(true);
    };
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) shown.close();
    };
    shown.addEventListener('close', forget);
    shown.addEventListener('click', closeOnBackdrop);
    return () => {
      shown.removeEventListener('close', forget);
      shown.removeEventListener('click', closeOnBackdrop);
    };
  }, []);

  return (
    <DetailModal frame={frame} onClose={() => dialog()?.close()}>
      {sheet && !sheet.screen && <UseCaseSheet key={drawn} sheet={sheet.sheet} />}
      {sheet && sheet.screen && <FrontUseCaseSheet key={drawn} sheet={sheet.sheet} onScenario={(key) => (dialog()?.close(), openers.openScenario(key))} />}
    </DetailModal>
  );
}
