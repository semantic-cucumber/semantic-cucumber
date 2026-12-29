import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FAILURE_OWED_FAMILIES } from '../../../../../../../model/dependencies/dependency-outage';
import { familySaidOf } from '../../../../../../ui/text/case-labels';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { declaredSystemsOf } from '../../../../../../../model/judgements/project/coverage/declared-systems';
import { useCommand } from '../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../shell/start/page-context';
import {
  buildSystemDetail,
  buildSystemEntries,
  systemSheetScreenOf,
  systemSourceOf,
  type SystemModelScenario,
  type SystemSheetScreen as SystemSheetView,
} from './system-view';
import { TrailCrumbs, TrailLevels, useSheetTrail } from '../../../../../../ui/components/SheetTrail';
import { shownAt } from '../../../../../../ui/text/shown';
import { OPEN_SYSTEM_COMMAND } from './open-system';

/** What the sheet asks of the page beyond the Box: a view of the explorer, and a scenario opened there. */
interface ExplorerLinks {
  readonly showExplore?: (view: string) => void;
  readonly showScenarioBoxIn?: (key: string, container: Element) => () => void;
  readonly wayReport?: { readonly open: (key: string) => void };
}

type Viewed = HTMLElement & { shownView?: unknown };

/**
 * The sheet of a system, computed from the model the page holds when opened: its slices first, then the scenarios
 * touching it. A scenario is shown inside the sheet, the explorer's Box lent under a trail back to the system.
 */
export function SystemSheetScreen({ view: model }: { readonly view: ReportModel }) {
  const { translate, translateKey, actions } = usePageContext();
  const links = actions as ExplorerLinks;
  const head = useRef<HTMLDivElement>(null);
  const source = useMemo(() => systemSourceOf(model.scenariosWithOneAct as readonly SystemModelScenario[], model.execution, model.systems, declaredSystemsOf(model)), [model]);
  const entries = useMemo(() => buildSystemEntries(source), [source]);
  const [opened, open] = useState<{ readonly name: string; readonly opening: number } | null>(null);
  const entry = opened && entries.find((candidate) => candidate.name === opened.name);
  const sheet = useMemo(() => {
    if (!entry) return null;
    const context = { apiSystems: (model.apis ?? []).map((api) => api.system), declaresEvents: (model.events ?? []).length > 0, scenarios: source.scenarios };
    return systemSheetScreenOf(entry, buildSystemDetail(entry, source), context, FAILURE_OWED_FAMILIES, familySaidOf);
  }, [opened]);
  const dialog = () => head.current?.parentElement as HTMLDialogElement | null | undefined;
  const trail = useSheetTrail(dialog);
  useCommand(OPEN_SYSTEM_COMMAND, (name: string) => {
    if (!entries.some((candidate) => candidate.name === name)) return;
    trail.backTo(0);
    open((now) => ({ name, opening: (now?.opening ?? 0) + 1 }));
  });
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown || sheet === null) return;
    (shown as Viewed).shownView = sheet;
    if (!shown.open) shown.showModal();
  }, [opened]);
  useLayoutEffect(() => {
    const shown = dialog();
    if (!shown) return undefined;
    const closeOnBackdrop = (event: Event) => {
      if (event.target === event.currentTarget) shown.close();
    };
    shown.addEventListener('click', closeOnBackdrop);
    return () => shown.removeEventListener('click', closeOnBackdrop);
  }, []);

  const showScenario = (key: string, name: string) => {
    const leave = { label: translateKey('sheet.openInExplorer'), go: () => links.wayReport?.open(key) };
    trail.down({ label: name, leave, lend: (place) => links.showScenarioBoxIn?.(key, place) }, entry!.name);
  };
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <div class="sheet-title">
          <p class="eyebrow" id="systemDlgEyebrow" {...(sheet ? shownAt('eyebrow') : {})}>
            {sheet ? translate(sheet.eyebrow) : ''}
          </p>
          <h4 class="uc-dlg-h" id="systemDlgTitle" {...(sheet ? shownAt('title') : {})}>
            {sheet?.title ?? ''}
          </h4>
        </div>
        <button
          type="button"
          class="uc-dlg-x"
          id="systemDlgClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog()?.close()}
        >
          ×
        </button>
      </div>
      <TrailCrumbs trail={trail.trail} onBack={trail.backTo} onLeave={trail.leave} />
      <div class="trail-root" id="systemDlgBody" hidden={trail.deep}>
        {sheet && opened && (
          <SystemSheetBody
            key={opened.opening}
            sheet={sheet}
            onScenario={showScenario}
            onSee={(view) => {
              dialog()?.close();
              links.showExplore?.(view);
            }}
          />
        )}
      </div>
      <TrailLevels trail={trail.trail} />
    </>
  );
}

function SystemSheetBody({
  sheet,
  onScenario,
  onSee,
}: {
  readonly sheet: SystemSheetView;
  readonly onScenario: (key: string, name: string) => void;
  readonly onSee: (view: string) => void;
}) {
  const { translate } = usePageContext();
  const scenarioButton = (named: { readonly key: string; readonly name: string }, path: string) => (
    <button
      type="button"
      class="system-sheet__scenario"
      data-key={encodeURIComponent(named.key)}
      {...shownAt(`${path}.name`)}
      onClick={() => onScenario(named.key, named.name.trim())}
    >
      {named.name}
    </button>
  );
  return (
    <>
      <div class="sheet-figures">
        {sheet.figures.map((figure, at) => (
          <div class={`sheet-figures__figure${figure.zero ? ' sheet-figures__figure--zero' : ''}`}>
            <b {...shownAt(`figures.${at}.value`)}>{figure.value}</b>
            <span {...shownAt(`figures.${at}.label`)}>{translate(figure.label)}</span>
          </div>
        ))}
      </div>
      {sheet.sections.map((section, at) => {
        const prose = section.title.key !== 'systems.slice.tables' && section.title.key !== 'systems.slice.keys';
        return (
          <>
            <div class="system-sheet__heading" {...shownAt(`sections.${at}.title`)}>
              {translate(section.title)}
            </div>
            {section.slices.map((slice, sliceAt) => {
              const path = `sections.${at}.slices.${sliceAt}`;
              return (
                <div class="system-sheet__slice">
                  <div class={`system-sheet__slice-name${prose ? ' system-sheet__slice-name--prose' : ''}`} {...shownAt(`${path}.name`)}>
                    {slice.name}
                  </div>
                  {slice.folds.map((fold, foldAt) => (
                    <details>
                      <summary {...shownAt(`${path}.folds.${foldAt}.summary`)}>{translate(fold.summary)}</summary>
                      {fold.scenarios.map((named, scenarioAt) => (
                        <div class="system-sheet__scenario-row">{scenarioButton(named, `${path}.folds.${foldAt}.scenarios.${scenarioAt}`)}</div>
                      ))}
                    </details>
                  ))}
                </div>
              );
            })}
          </>
        );
      })}
      {sheet.links.length > 0 && (
        <div class="system-sheet__links">
          {sheet.links.map((link, at) => (
            <a data-see={link.see} {...shownAt(`links.${at}.text`)} onClick={() => onSee(link.see)}>
              {translate(link.text)}
            </a>
          ))}
        </div>
      )}
      <div class="system-sheet__heading" {...shownAt('scenariosTitle')}>
        {translate(sheet.scenariosTitle)}
      </div>
      {sheet.empty ? (
        <p class="muted" {...shownAt('empty')}>
          {translate(sheet.empty)}
        </p>
      ) : (
        sheet.scenarios.map((named, at) => (
          <div class="system-sheet__scenario-row">
            {scenarioButton(named, `scenarios.${at}`)}
            <span class="system-sheet__roles">
              {named.roles.map((role, roleAt) => (
                <span class={`system-sheet__role system-sheet__role--${role.role}`} {...shownAt(`scenarios.${at}.roles.${roleAt}.text`)}>
                  {translate(role.text)}
                </span>
              ))}
            </span>
          </div>
        ))
      )}
    </>
  );
}
