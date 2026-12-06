import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useAddress, useCommand } from '../../../../../../shell/navigation/page-link';
import { useShowPayload } from '../scenario/payload/show-payload';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { incompleteAddressOf, incompleteFilterOfAddress, incompleteInputOf, offersIncompleteView, peekOf, type IncompleteScreenInput } from './incomplete-list';
import { incompleteScreenOf, type IncompletePageState, type IncompleteScreen as IncompleteView } from './incomplete-view';
import { type IncompleteOrder } from './incomplete-reading';
import type { IncompletenessKind } from '../../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { readableLabel } from '../../../../../../ui/text/labels';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { shownAt } from '../../../../../../ui/text/shown';
import { useMoment } from '../../../../../../ui/components/Moment';
import { OPEN_SCENARIO_BOX_COMMAND, SHOW_PROBLEM_EXAMPLE_COMMAND } from './IncompleteDialogs';
import { IncompleteFilters, type FilterGestures } from './IncompleteFilters';
import { IncompleteGroups, type Peeks, type RowGestures } from './IncompleteGroups';

type Family = IncompletePageState['family'];
type Kind = IncompletenessKind;

interface ReaderChoices extends IncompletePageState {
  readonly openMenu: Family | null;
  readonly peeks: Peeks;
}

const NOTHING_CHOSEN: ReaderChoices = { family: '', kind: '', order: 'problemsDesc', expanded: [], folded: [], openMenu: null, peeks: new Map() };

/** The incomplete view, fed by the model the page holds: its screen is computed again for each choice of the reader. */
export function IncompleteScreen({ view: model }: { readonly view: ReportModel }) {
  if (!offersIncompleteView(model.incompleteness)) return <Unoffered />;
  return <IncompleteList input={incompleteInputOf(model)} />;
}

/** The view a report without incomplete scenarios never opens: its frame, empty, as the page wrote it. */
function Unoffered() {
  const { translateKey } = usePageContext();
  return (
    <>
      <div class="view-head">
        <div>
          <h2 class="view-title" id="incTitle"></h2>
          <p class="view-lede" id="incScope"></p>
        </div>
      </div>
      <div class="inc-filters" id="incFilters" role="group" data-i18n-aria-label="incomplete.filters" aria-label={translateKey('incomplete.filters')}></div>
      <div class="inc-explain">
        <p id="incExplain"></p>
        <ul
          class="inc-family-kinds"
          id="incFamilyKinds"
          data-i18n-aria-label="incomplete.familyKinds"
          hidden
          aria-label={translateKey('incomplete.familyKinds')}
        ></ul>
        <button type="button" class="inc-example-toggle" id="incExampleToggle" hidden></button>
      </div>
      <OrderChoice orders={[]} onOrder={() => undefined} />
      <div id="incRows"></div>
    </>
  );
}

function IncompleteList({ input }: { readonly input: IncompleteScreenInput }) {
  const { translate, translateKey, locale, commands } = usePageContext();
  const [choices, choose] = useState(NOTHING_CHOSEN);
  const first = useRef<HTMLDivElement>(null);
  const screen = useMemo(() => incompleteScreenOf(input, choices, { readableLabel }, locale), [input, choices, locale]);
  const byKey = useMemo(() => new Map(input.scenarios.map((scenario) => [scenario.key, scenario])), [input]);
  const container = () => first.current?.parentElement ?? null;
  // Every redraw of the list drops the peeks built on it, as the page drew its rows again.
  const redraw = (change: Partial<ReaderChoices>) => choose((now) => ({ ...now, ...change, peeks: new Map() }));
  const filterOn = (family: Family, kind: Kind | '') => {
    redraw({ family, kind, openMenu: null });
    record(true);
  };
  const filterOnAddress = (problem: string) => {
    const chosen = incompleteFilterOfAddress(problem);
    filterOn(chosen.family, chosen.kind);
  };
  const record = useAddress(
    () => {
      const problem = incompleteAddressOf(choices);
      return container()?.hidden === false && problem ? { problem } : {};
    },
    (address) => filterOnAddress(address['explore'] === 'incomplete' ? (address['problem'] ?? '') : ''),
  );
  useCommand('filterIncomplete', (family: Family, kind?: Kind | '') => filterOn(family, kind || ''));
  const showPayload = useShowPayload();
  const openExample = (kind: Kind) => {
    commands[SHOW_PROBLEM_EXAMPLE_COMMAND]?.(kind, kind === choices.kind ? null : () => filterOnAddress(kind));
  };
  const closeMenus = () => choose((now) => (now.openMenu === null ? now : { ...now, openMenu: null }));
  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target as Element | null;
      if (!target?.closest || !target.closest('.inc-family')) closeMenus();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenus();
    };
    document.addEventListener('click', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  useLayoutEffect(() => {
    const shownOn = container();
    if (shownOn !== null) Object.assign(shownOn, { shownView: screen });
  });
  const filterGestures: FilterGestures = {
    onFamily: (family) => filterOn(family, ''),
    onKind: (kind) => filterOnAddress(kind),
    onMenu: (family) => choose((now) => ({ ...now, openMenu: now.openMenu === family ? null : family })),
  };
  const toggled = (values: readonly string[], value: string) => (values.includes(value) ? values.filter((each) => each !== value) : [...values, value]);
  const rowGestures: RowGestures = {
    onFold: (domain) => redraw({ folded: toggled(choices.folded, domain) }),
    onExpandAll: (domain) => {
      const keys = screen.groups.find((group) => group.domain === domain)?.rows.map((row) => row.key) ?? [];
      const allOpen = keys.every((key) => choices.expanded.includes(key));
      redraw({
        expanded: allOpen
          ? choices.expanded.filter((key) => !keys.includes(key))
          : [...choices.expanded, ...keys.filter((key) => !choices.expanded.includes(key))],
      });
    },
    onExpand: (key) => redraw({ expanded: toggled(choices.expanded, key) }),
    onBox: (key) => commands[OPEN_SCENARIO_BOX_COMMAND]?.(key),
    onExample: openExample,
    onPayload: showPayload,
    onPeek: (at) => {
      const problem = problemAt(screen, at);
      const scenario = problem === undefined ? undefined : byKey.get(problem.key);
      const steps = peekOf(scenario ?? { key: '', feature: '', line: 0, gherkin: [] }, Number(problem?.line.slice(1)));
      choose((now) => ({ ...now, peeks: new Map([...now.peeks, [at, steps]]) }));
    },
  };
  return (
    <>
      <div class="view-head" ref={first}>
        <div>
          <h2 class="view-title" id="incTitle" {...shownAt('title')}>
            {translate(screen.title)}
          </h2>
          <Scope scope={screen.scope} />
        </div>
      </div>
      <IncompleteFilters filters={screen.filters} openMenu={choices.openMenu} gestures={filterGestures} />
      <div class="inc-explain">
        <p id="incExplain" {...shownAt('explanation')}>
          {translate(screen.explanation)}
        </p>
        <ul
          class="inc-family-kinds"
          id="incFamilyKinds"
          data-i18n-aria-label="incomplete.familyKinds"
          hidden={screen.familyKinds.length === 0}
          aria-label={translateKey('incomplete.familyKinds')}
        >
          {screen.familyKinds.map((each, index) => (
            <li class="inc-family-kind">
              <span class="inc-family-kind-name" {...shownAt(`familyKinds.${index}.label familyKinds.${index}.count`)}>
                {`${translate(each.label)} `}
                <b>{each.count}</b>
              </span>{' '}
              <button
                type="button"
                class="inc-family-example"
                data-kind={each.kind}
                {...shownAt(`familyKinds.${index}.example`)}
                onClick={() => openExample(each.kind)}
              >
                {translate(each.example)}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          class="inc-example-toggle"
          id="incExampleToggle"
          hidden={screen.example.kind === null}
          {...shownAt('example.label')}
          onClick={() => screen.example.kind !== null && openExample(screen.example.kind)}
        >
          {translate(screen.example.label)}
        </button>
      </div>
      <OrderChoice orders={screen.orders} onOrder={(order) => redraw({ order })} />
      <IncompleteGroups groups={screen.groups} peeks={choices.peeks} gestures={rowGestures} />
    </>
  );
}

function Scope({ scope }: { readonly scope: IncompleteView['scope'] }) {
  const { translateKey } = usePageContext();
  if (scope.endedAt === undefined) return <ScopeSaid text={translateKey(scope.key)} />;
  return <DatedScope scopeKey={scope.key} endedAt={scope.endedAt} />;
}

function DatedScope({ scopeKey, endedAt }: { readonly scopeKey: string; readonly endedAt: string | number }) {
  const { translateKey } = usePageContext();
  return <ScopeSaid text={translateKey(scopeKey, { date: useMoment(endedAt) })} dated />;
}

function ScopeSaid({ text, dated = false }: { readonly text: string; readonly dated?: boolean }) {
  return (
    <p class="view-lede" id="incScope" {...shownAt('scope')} {...(dated ? { 'data-shown-as': 'date' } : {})}>
      {text}
    </p>
  );
}

function OrderChoice({ orders, onOrder }: { readonly orders: IncompleteView['orders']; readonly onOrder: (order: IncompleteOrder) => void }) {
  const { translate, translateKey } = usePageContext();
  return (
    <div class="inc-tools">
      <label class="inc-order">
        <span data-i18n="incomplete.order">{translateKey('incomplete.order')}</span>{' '}
        <select id="incOrder" onChange={(event) => onOrder((event.currentTarget as HTMLSelectElement).value as IncompleteOrder)}>
          {orders.map((option, index) => (
            <option value={option.value} {...shownAt(`orders.${index}.label`)}>
              {translate(option.label)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** The problem a place of the list names, `groups.<g>.rows.<r>.problems.<p>`, with the key of its row. */
function problemAt(screen: IncompleteView, at: string): { readonly key: string; readonly line: string } | undefined {
  const [, group, , row, , problem] = at.split('.').map(Number);
  const shownRow = screen.groups[group ?? -1]?.rows[row ?? -1];
  const shownProblem = shownRow?.problems?.[problem ?? -1];
  return shownRow === undefined || shownProblem === undefined ? undefined : { key: shownRow.key, line: shownProblem.line };
}
