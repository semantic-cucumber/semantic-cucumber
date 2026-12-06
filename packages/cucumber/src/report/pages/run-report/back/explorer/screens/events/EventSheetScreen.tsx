import { closeOnceGivenBack } from '../../page-link/close-once-given-back';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { caseSaidOf } from '../../../../../../ui/text/case-labels';
import { eventSheetScreenOf, type EventSheetScreen as EventSheetView } from './event-view';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { useCommand } from '../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { useLentBox } from '../../page-link/box-lending';
import { shownAt } from '../../../../../../ui/text/shown';
import { UseCaseRow } from './EventCard';
import { OPEN_EVENT_COMMAND } from './open-event';
import { scenariosWithOneActOf } from '../../../../../../../model/judgements/project/migration/scenarios-of-one-act';

/** What the sheet asks of the page beyond the Box: the page of a scenario, in the explorer. */
interface ScenarioPageLink {
  readonly openScenarioByKey?: (key: string) => void;
}

type Viewed = HTMLElement & { shownView?: unknown };

/**
 * The sheet of an event, computed from the model the page holds when opened: the use cases it triggers, the scenarios
 * that receive it, the explorer's Box lent for the one picked. Each opening is drawn anew; closed, it keeps the last.
 */
export function EventSheetScreen({ view: model }: { readonly view: ReportModel }) {
  const { translate, translateKey, actions } = usePageContext();
  const head = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLSelectElement>(null);
  const box = useLentBox();
  const [opened, open] = useState<{ readonly id: string; readonly opening: number } | null>(null);
  const sheet = useMemo(() => {
    const event = opened && (model.events ?? []).find((candidate) => candidate.id === opened.id);
    return event ? eventSheetScreenOf(event as never, model.actions as never, scenariosWithOneActOf(model) as never, caseSaidOf) : null;
  }, [model, opened]);
  const dialog = () => head.current?.parentElement as HTMLDialogElement | null | undefined;
  const eventBox = () => dialog()?.querySelector('#eventBox') ?? null;

  useCommand(OPEN_EVENT_COMMAND, (id: string) => {
    if (!(model.events ?? []).some((event) => event.id === id)) return;
    open((now) => ({ id, opening: (now?.opening ?? 0) + 1 }));
  });
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown || sheet === null) return;
    (shown as Viewed).shownView = sheet;
    if (!shown.open) shown.showModal();
    const first = sheet.receivers[0];
    const container = eventBox();
    if (first && container) box.lend(first.key, container);
  }, [opened]);
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown) return undefined;
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) shown.close();
    };
    shown.addEventListener('close', box.giveBack);
    shown.addEventListener('click', closeOnBackdrop);
    return () => {
      shown.removeEventListener('close', box.giveBack);
      shown.removeEventListener('click', closeOnBackdrop);
    };
  }, []);

  const openPage = () => {
    const key = picker.current ? decodeURIComponent(picker.current.value) : null;
    closeOnceGivenBack(box.giveBack, dialog());
    if (key !== null) (actions as ScenarioPageLink).openScenarioByKey?.(key);
  };
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <div class="sheet-title">
          <p class="eyebrow" id="eventDlgEyebrow" {...(sheet ? shownAt('eyebrow') : {})}>
            {sheet ? translate(sheet.eyebrow) : ''}
          </p>
          <h4 class="uc-dlg-h" id="eventDlgTitle" {...(sheet ? shownAt('title') : {})}>
            {sheet?.title ?? ''}
          </h4>
          <div class="sheet-meta" id="eventDlgMeta" {...(sheet ? shownAt('meta') : {})}>
            {sheet ? translate(sheet.meta) : ''}
          </div>
        </div>
        <button
          type="button"
          class="uc-dlg-x"
          id="eventDlgClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog()?.close()}
        >
          ×
        </button>
      </div>
      <div id="eventDlgBody">
        {sheet && opened && (
          <EventSheetBody key={opened.opening} sheet={sheet} picker={picker} onPick={(key) => box.lend(key, eventBox()!)} onPage={openPage} />
        )}
      </div>
    </>
  );
}

function EventSheetBody({
  sheet,
  picker,
  onPick,
  onPage,
}: {
  readonly sheet: EventSheetView;
  readonly picker: { current: HTMLSelectElement | null };
  readonly onPick: (key: string) => void;
  readonly onPage: () => void;
}) {
  const { translate, translateKey } = usePageContext();
  // Where the page moves its Box: drawn once, so that what the page moves in stays.
  const eventBox = useMemo(() => <div id="eventBox"></div>, []);
  return (
    <>
      <div class="sheet-figures">
        {sheet.figures.map((figure, at) => (
          <div>
            <b {...shownAt(`figures.${at}.value`)}>{figure.value}</b>
            <span {...shownAt(`figures.${at}.label`)}>{translate(figure.label)}</span>
          </div>
        ))}
      </div>
      {sheet.useCases.length > 0 && (
        <ul class="event-checklist event-sheet__use-cases">
          {sheet.useCases.map((summary, at) => (
            <UseCaseRow summary={summary} path={`useCases.${at}`} />
          ))}
        </ul>
      )}
      {sheet.receivers.length ? (
        <>
          <div class="event-sheet__scenario-pick">
            <label for="eventScenario">{translateKey('events.dialog.scenario')}</label>
            <select id="eventScenario" ref={picker} onChange={(event) => onPick(decodeURIComponent((event.currentTarget as HTMLSelectElement).value))}>
              {sheet.receivers.map((receiver, at) => (
                <option value={encodeURIComponent(receiver.key)} {...shownAt(`receivers.${at}.label`)}>
                  {translate(receiver.label)}
                </option>
              ))}
            </select>
            <button type="button" class="inc-page" id="eventScenarioPage" onClick={onPage}>
              {translateKey('incomplete.openPage')}
            </button>
          </div>
          {eventBox}
        </>
      ) : (
        <p class="muted" {...shownAt('empty')}>
          {translate(sheet.empty!)}
        </p>
      )}
    </>
  );
}
