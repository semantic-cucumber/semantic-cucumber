import { closeOnceGivenBack } from '../../page-link/close-once-given-back';
import { runKeyOf } from '../../../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { scenarioAddressOf, scenarioAt } from '../../store/scenario-address';
import { isFrontCorpus } from '../../../../../../../model/judgements/project/front-facet';
import { domainRuleExampleOf, incompleteBoxTitleOf, incompleteExampleOf, type IncompleteExample } from './incomplete-view';
import type { IncompletenessKind } from '../../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { useAddress, useCommand } from '../../../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../ui/text/shown';

/** The commands the two dialogs lend: the example of a problem, the rule of the folders, the Box of a scenario. */
export const SHOW_PROBLEM_EXAMPLE_COMMAND = 'showProblemExample';
export const SHOW_DOMAIN_RULE_COMMAND = 'showDomainRule';
export const OPEN_SCENARIO_BOX_COMMAND = 'openScenarioBox';

type Viewed = HTMLElement & { shownView?: unknown };
type BoxScenario = Parameters<typeof incompleteBoxTitleOf>[0] & Parameters<typeof runKeyOf>[0];

/** What the dialogs read of the report: its scenarios, and its pages, which make a front. */
interface IncompleteModel {
  readonly scenarios?: readonly BoxScenario[];
  readonly pages?: Parameters<typeof isFrontCorpus>[0];
}

/** The views that list scenarios, over which the Box of one opens. */
const LIST_VIEWS = ['incomplete'];

/** The code that makes a problem, then the code that fixes it: read on demand, from the Incomplete view or a domain of the home. */
export function IncompleteExampleDialog() {
  const { translate, translateKey } = usePageContext();
  const [shown, setShown] = useState<{ readonly example: IncompleteExample; readonly filter: (() => void) | null; readonly drawing: number } | null>(null);
  const head = useRef<HTMLDivElement>(null);
  const dialog = () => head.current!.parentElement as HTMLDialogElement & Viewed;
  const show = (example: IncompleteExample, filter: (() => void) | null) => setShown((before) => ({ example, filter, drawing: (before?.drawing ?? 0) + 1 }));
  useCommand(SHOW_PROBLEM_EXAMPLE_COMMAND, (kind: IncompletenessKind, filter: (() => void) | null) => show(incompleteExampleOf(kind, filter !== null), filter));
  useCommand(SHOW_DOMAIN_RULE_COMMAND, () => show(domainRuleExampleOf(), null));
  useLayoutEffect(() => {
    if (shown === null) return;
    dialog().shownView = shown.example;
    if (!dialog().open) dialog().showModal();
  }, [shown?.drawing]);
  useLayoutEffect(() => {
    const element = dialog();
    const backdrop = (event: Event) => {
      if (event.target === element) element.close();
    };
    element.addEventListener('click', backdrop);
    return () => element.removeEventListener('click', backdrop);
  }, []);
  const example = shown?.example ?? null;
  const filter = () => {
    dialog().close();
    shown?.filter?.();
  };
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <div class="sheet-title">
          <h4 class="uc-dlg-h" id="incExampleTitle" {...(example !== null ? shownAt('title') : {})}>
            {example !== null ? translate(example.title) : ''}
          </h4>
        </div>
        <button
          type="button"
          class="uc-dlg-x"
          id="incExampleClose"
          data-i18n-aria-label="dialog.close"
          aria-label={translateKey('dialog.close')}
          onClick={() => dialog().close()}
        >
          ×
        </button>
      </div>
      <p class="inc-example-explain" id="incExampleExplain" {...(example !== null ? shownAt('explain') : {})}>
        {example !== null ? translate(example.explain) : ''}
      </p>
      <div class="inc-example" id="incExampleBody">
        {example !== null ? (
          <>
            <div class="tuto-tag bad" {...shownAt('bad.tag')}>
              {translate(example.bad.tag)}
            </div>
            <div class="tuto-code bad" {...shownAt('bad.code')}>
              {translate(example.bad.code)}
            </div>
            <div class="tuto-tag ok" {...shownAt('ok.tag')}>
              {translate(example.ok.tag)}
            </div>
            <div class="tuto-code ok" {...shownAt('ok.code')}>
              {translate(example.ok.code)}
            </div>
          </>
        ) : null}
      </div>
      <div class="inc-example-foot">
        <button
          type="button"
          class="inc-example-filter"
          id="incExampleFilter"
          data-i18n="incomplete.example.filter"
          hidden={example !== null && !example.filter}
          onClick={filter}
        >
          {translateKey('incomplete.example.filter')}
        </button>
      </div>
    </>
  );
}

/** The Box of a scenario in a dialog, over a list of scenarios: the explorer's Box moves in, then back. */
export function IncompleteBoxDialog({ view: model }: { readonly view: IncompleteModel }) {
  if (isFrontCorpus(model.pages ?? [])) return <BoxDialogFrame />;
  return <BoxDialog model={model} />;
}

function BoxDialogFrame({
  title = null,
  head,
  onPage,
  onClose,
}: {
  readonly title?: { readonly name: string; readonly where: string } | null;
  readonly head?: { current: HTMLDivElement | null };
  readonly onPage?: () => void;
  readonly onClose?: () => void;
}) {
  const { translateKey } = usePageContext();
  return (
    <>
      <div class="uc-dlg-head" ref={head}>
        <div class="sheet-title">
          <h4 class="uc-dlg-h" id="incBoxTitle">
            {title?.name ?? ''}
          </h4>
          <div class="sheet-meta" id="incBoxWhere">
            {title?.where ?? ''}
          </div>
        </div>
        <button type="button" class="inc-page" id="incBoxPage" data-i18n="incomplete.openPage" onClick={onPage}>
          {translateKey('incomplete.openPage')}
        </button>
        <button type="button" class="uc-dlg-x" id="incBoxClose" data-i18n-aria-label="dialog.close" aria-label={translateKey('dialog.close')} onClick={onClose}>
          ×
        </button>
      </div>
      <div id="incBoxBody"></div>
    </>
  );
}

function BoxDialog({ model }: { readonly model: IncompleteModel }) {
  const { actions } = usePageContext();
  const scenarios = model.scenarios ?? [];
  const [shown, setShown] = useState<{ readonly key: string; readonly drawing: number } | null>(null);
  const head = useRef<HTMLDivElement>(null);
  const shownKey = useRef<string | null>(null);
  const restore = useRef<(() => void) | null>(null);
  const dialog = () => head.current!.parentElement as HTMLDialogElement;
  const body = () => dialog().querySelector('#incBoxBody')!;
  const scenarioOf = (key: string) => scenarios.find((scenario) => runKeyOf(scenario) === key);
  const lend = actions['showScenarioBoxIn'] as ((key: string, container: Element) => () => void) | undefined;

  const release = () => {
    restore.current?.();
    restore.current = null;
    shownKey.current = null;
  };
  const open = (key: string) => {
    if (scenarioOf(key) === undefined || lend === undefined) return;
    release();
    shownKey.current = key;
    setShown((before) => ({ key, drawing: (before?.drawing ?? 0) + 1 }));
  };
  const close = () => {
    if (dialog().open) dialog().close();
    else release();
  };
  const record = useAddress(
    () => {
      const key = shownKey.current;
      return key !== null && dialog().open ? { scenario: scenarioAddressOf(scenarioOf(key)!) } : {};
    },
    (address) => {
      const scenario = LIST_VIEWS.includes(address['explore'] ?? '') && address['scenario'] ? scenarioAt(scenarios, address['scenario']) : undefined;
      if (scenario) open(runKeyOf(scenario));
      else close();
    },
  );
  useCommand(OPEN_SCENARIO_BOX_COMMAND, open);
  useLayoutEffect(() => {
    if (shown === null) return;
    if (!dialog().open) dialog().showModal();
    restore.current = lend!(shown.key, body());
    record(true);
  }, [shown?.drawing]);
  useLayoutEffect(() => {
    const element = dialog();
    const closed = () => {
      if (shownKey.current === null) return;
      release();
      record(false);
    };
    const backdrop = (event: Event) => {
      if (event.target === element) element.close();
    };
    element.addEventListener('close', closed);
    element.addEventListener('click', backdrop);
    return () => {
      element.removeEventListener('close', closed);
      element.removeEventListener('click', backdrop);
    };
  }, []);
  const toExplorer = () => {
    const key = shownKey.current;
    closeOnceGivenBack(release, dialog());
    if (key !== null) (actions['openScenarioByKey'] as ((key: string) => void) | undefined)?.(key);
  };
  const scenario = shown === null ? undefined : scenarioOf(shown.key);
  return <BoxDialogFrame title={scenario ? incompleteBoxTitleOf(scenario) : null} head={head} onPage={toExplorer} onClose={() => dialog().close()} />;
}
