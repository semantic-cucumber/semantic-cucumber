import { usePageContext } from '../../../../../../shell/start/page-context';
import type { IncompleteGherkinStep, IncompleteGroupShown, IncompleteProblemShown, IncompleteRowShown } from './incomplete-view';
import type { PeekStep, SilentEffect } from './incomplete-list';
import { shownAt } from '../../../../../../ui/text/shown';
import { IncompleteChip } from './IncompleteChip';

type Kind = IncompleteProblemShown['kind'];

export interface RowGestures {
  readonly onFold: (domain: string) => void;
  readonly onExpandAll: (domain: string) => void;
  readonly onExpand: (key: string) => void;
  readonly onBox: (key: string) => void;
  readonly onExample: (kind: Kind) => void;
  readonly onPayload: (payloads: readonly SilentEffect[]) => void;
  /** A problem's line looked at: its peek, built then, never before. */
  readonly onPeek: (at: string) => void;
}

/** The peeks built so far, by the place of their problem; none until the reader looks at a line. */
export type Peeks = ReadonlyMap<string, readonly PeekStep[]>;

/** The incomplete scenarios, domain by domain. */
export function IncompleteGroups({
  groups,
  peeks,
  gestures,
}: {
  readonly groups: readonly IncompleteGroupShown[];
  readonly peeks: Peeks;
  readonly gestures: RowGestures;
}) {
  return (
    <div id="incRows">
      {groups.map((group, index) => (
        <IncompleteGroup group={group} path={`groups.${index}`} peeks={peeks} gestures={gestures} />
      ))}
    </div>
  );
}

function IncompleteGroup({
  group,
  path,
  peeks,
  gestures,
}: {
  readonly group: IncompleteGroupShown;
  readonly path: string;
  readonly peeks: Peeks;
  readonly gestures: RowGestures;
}) {
  const { translate } = usePageContext();
  return (
    <section class="inc-group" data-domain={encodeURIComponent(group.domain)}>
      <header class="inc-group-head">
        <button
          type="button"
          class="inc-group-toggle"
          aria-expanded={group.folded ? 'false' : 'true'}
          {...shownAt(`${path}.title`)}
          onClick={() => gestures.onFold(group.domain)}
        >
          {translate(group.title)}
        </button>
        <span class="inc-group-stats" {...shownAt(`${path}.stats`)}>
          {translate(group.stats)}
        </span>
        <button type="button" class="inc-expand-all" hidden={group.folded} {...shownAt(`${path}.expandAll`)} onClick={() => gestures.onExpandAll(group.domain)}>
          {translate(group.expandAll)}
        </button>
      </header>
      <div class="inc-group-rows" hidden={group.folded}>
        {group.rows.map((row, index) => (
          <IncompleteRow row={row} path={`${path}.rows.${index}`} peeks={peeks} gestures={gestures} />
        ))}
      </div>
    </section>
  );
}

function IncompleteRow({
  row,
  path,
  peeks,
  gestures,
}: {
  readonly row: IncompleteRowShown;
  readonly path: string;
  readonly peeks: Peeks;
  readonly gestures: RowGestures;
}) {
  const { translate } = usePageContext();
  return (
    <article class="inc-row" data-key={encodeURIComponent(row.key)}>
      <div class="inc-head">
        <div>
          <div class="inc-name" {...shownAt(`${path}.name`)}>
            {row.name}
          </div>
          <div class="inc-where" {...shownAt(`${path}.where`)}>
            {row.where}
          </div>
        </div>
      </div>
      {row.gherkin !== null ? (
        <div class="inc-gherkin">
          <ScenarioGherkin gherkin={row.gherkin} path={`${path}.gherkin`} onExample={gestures.onExample} />
        </div>
      ) : (
        <ul class="inc-problems">
          {(row.problems ?? []).map((problem, index) => (
            <IncompleteProblem problem={problem} path={`${path}.problems.${index}`} peek={peeks.get(`${path}.problems.${index}`)} gestures={gestures} />
          ))}
        </ul>
      )}
      <div class="inc-actions">
        <button
          type="button"
          class="inc-gherkin-toggle"
          aria-expanded={row.open ? 'true' : 'false'}
          {...shownAt(`${path}.toggle`)}
          onClick={() => gestures.onExpand(row.key)}
        >
          {translate(row.toggle)}
        </button>
        <button type="button" class="inc-box" {...shownAt(`${path}.box`)} onClick={() => gestures.onBox(row.key)}>
          {translate(row.box)}
        </button>
      </div>
    </article>
  );
}

function IncompleteProblem({
  problem,
  path,
  peek,
  gestures,
}: {
  readonly problem: IncompleteProblemShown;
  readonly path: string;
  readonly peek: readonly PeekStep[] | undefined;
  readonly gestures: RowGestures;
}) {
  const { translate } = usePageContext();
  const look = () => {
    if (problem.peekable && peek === undefined) gestures.onPeek(path);
  };
  return (
    <li class="inc-problem">
      <IncompleteChip chip={problem} path={path} onExample={gestures.onExample} />{' '}
      <span class="inc-at" data-line={problem.line.slice(1)} onMouseOver={look} onFocusIn={look}>
        {problem.peekable ? (
          <span class="inc-line inc-line-peek" tabIndex={0} {...shownAt(`${path}.line`)}>
            {problem.line}
          </span>
        ) : (
          <span class="inc-line" {...shownAt(`${path}.line`)}>
            {problem.line}
          </span>
        )}
        {peek !== undefined && peek.length > 0 && <StepsPeek steps={peek} />}
      </span>{' '}
      {problem.payloads.length > 0 ? (
        <span
          class="inc-text uc-card-cl"
          data-pl={encodeURIComponent(JSON.stringify(problem.payloads))}
          {...shownAt(`${path}.text`)}
          onClick={() => gestures.onPayload(problem.payloads)}
        >
          {translate(problem.text)}
          {problem.ways === undefined ? null : ` ${problem.ways}`}
          <span class="holes-list__open" aria-hidden="true">
            ↗
          </span>
        </span>
      ) : (
        <span class="inc-text" {...shownAt(`${path}.text`)}>
          {translate(problem.text)}
          {problem.ways === undefined ? null : ` ${problem.ways}`}
        </span>
      )}
    </li>
  );
}

/** The steps around a problem's line, its own marked: a view of its own, which the guard reads on it. */
function StepsPeek({ steps }: { readonly steps: readonly PeekStep[] }) {
  return (
    <ul class="inc-peek" role="tooltip" ref={(element) => void (element && Object.assign(element, { shownView: { steps } }))}>
      {steps.map((step, index) => (
        <li class={step.current ? 'inc-peek-on' : undefined}>
          <span class="inc-peek-n" {...shownAt(`steps.${index}.line`)}>
            {step.line}
          </span>{' '}
          <span {...shownAt(`steps.${index}.text`)}>
            <span class="inc-peek-kw" {...shownAt(`steps.${index}.keyword`)}>
              {step.keyword}
            </span>{' '}
            {step.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ScenarioGherkin({
  gherkin,
  path,
  onExample,
}: {
  readonly gherkin: NonNullable<IncompleteRowShown['gherkin']>;
  readonly path: string;
  readonly onExample: (kind: Kind) => void;
}) {
  return (
    <>
      {gherkin.onTitle.length > 0 && (
        <div class="inc-title-chips">
          {gherkin.onTitle.map((chip, index) => (
            <IncompleteChip chip={chip} path={`${path}.onTitle.${index}`} onExample={onExample} />
          ))}
        </div>
      )}
      {gherkin.steps.map((step, index) => (
        <GherkinStep step={step} path={`${path}.steps.${index}`} onExample={onExample} />
      ))}
    </>
  );
}

function GherkinStep({ step, path, onExample }: { readonly step: IncompleteGherkinStep; readonly path: string; readonly onExample: (kind: Kind) => void }) {
  return (
    <div class={`inc-step${step.background ? ' inc-step-bg' : ''}${step.faulty ? ' inc-step-faulty' : ''}`}>
      <span class="inc-line" {...shownAt(`${path}.line`)}>
        {step.line}
      </span>
      <span class="inc-step-kw" {...shownAt(`${path}.keyword`)}>
        {step.keyword}
      </span>
      <span class="inc-text" {...shownAt(`${path}.text`)}>
        {step.text}
      </span>
      {step.chips.length > 0 && (
        <span class="inc-step-chips">
          {step.chips.map((chip, index) => (
            <IncompleteChip chip={chip} path={`${path}.chips.${index}`} onExample={onExample} />
          ))}
        </span>
      )}
    </div>
  );
}
