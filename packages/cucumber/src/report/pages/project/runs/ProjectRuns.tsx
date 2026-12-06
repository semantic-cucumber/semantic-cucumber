import { useState } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import type { BranchTile, RunsSection, StackRunsView } from './branch-runs-view';

/** The reports of each branch's run, on the stack the menu chooses; the branches that do not last folded below. */
export function ProjectRuns({ runs, hidden }: { readonly runs: RunsSection; readonly hidden: boolean }) {
  const { translate } = usePageContext();
  const [chosen, choose] = useState(runs.stacks.find((stack) => stack.selected)?.stack ?? runs.stacks[0]?.stack);
  return (
    <section class="runs" id="runs" hidden={hidden}>
      <div class="runs-head">
        <h2 class="runs-title" {...shownAt('runs.title')}>
          {translate(runs.title)}
        </h2>
        {runs.stackLabel !== null && <StackMenu runs={runs} chosen={chosen} onChoose={choose} />}
      </div>
      {runs.stacks.map((stack, index) => (
        <StackRuns stack={stack} path={`runs.stacks.${index}`} hidden={stack.stack !== chosen} />
      ))}
    </section>
  );
}

function StackMenu({ runs, chosen, onChoose }: { readonly runs: RunsSection; readonly chosen: string | undefined; readonly onChoose: (stack: string) => void }) {
  const { translate } = usePageContext();
  return (
    <label class="runs-stack">
      <span {...shownAt('runs.stackLabel')}>{translate(runs.stackLabel!)}</span>
      <select id="runsStack" value={chosen} onChange={(event) => onChoose(event.currentTarget.value)}>
        {runs.stacks.map((stack, index) => (
          <option value={stack.stack} selected={stack.stack === chosen} {...shownAt(`runs.stacks.${index}.label`)}>
            {typeof stack.label === 'string' ? stack.label : translate(stack.label)}
          </option>
        ))}
      </select>
    </label>
  );
}

function StackRuns({ stack, path, hidden }: { readonly stack: StackRunsView; readonly path: string; readonly hidden: boolean }) {
  const { translate } = usePageContext();
  return (
    <div class="runs-of-stack" data-stack={stack.stack} hidden={hidden}>
      <div class="tiles">
        {stack.leading.map((tile, place) => (
          <BranchRunTile tile={tile} path={`${path}.leading.${place}`} />
        ))}
      </div>
      {stack.othersToggle !== null && (
        <details class="runs-others">
          <summary {...shownAt(`${path}.othersToggle`)}>{translate(stack.othersToggle)}</summary>
          <div class="tiles">
            {stack.others.map((tile, place) => (
              <BranchRunTile tile={tile} path={`${path}.others.${place}`} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function BranchRunTile({ tile, path }: { readonly tile: BranchTile; readonly path: string }) {
  const said = (
    <>
      <BranchName tile={tile} path={path} />
      <BranchRunWhen tile={tile} path={path} />
      <BranchRunSaid tile={tile} path={path} />
    </>
  );
  return tile.href === null ? (
    <div class="tile branch-tile no-run">{said}</div>
  ) : (
    <a class="tile branch-tile" href={tile.href}>
      {said}
    </a>
  );
}

function BranchName({ tile, path }: { readonly tile: BranchTile; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <span class="title branch-name">
      <span {...shownAt(`${path}.track`)}>{tile.track}</span>
      {tile.current !== null && (
        <span class="branch-current" {...shownAt(`${path}.current`)}>
          {translate(tile.current)}
        </span>
      )}
    </span>
  );
}

function BranchRunWhen({ tile, path }: { readonly tile: BranchTile; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <>
      {tile.when !== null && (
        <span class="tile-run" title={tile.exact ?? undefined} data-shown-title={`${path}.exact`} {...shownAt(`${path}.when`)}>
          {tile.when}
        </span>
      )}
      {tile.verdict !== null && (
        <span class="branch-verdict">
          <span class="branch-tally" {...shownAt(`${path}.verdict`)}>
            {tile.verdict}
          </span>
          {tile.failed !== null && (
            <span class="branch-failed" {...shownAt(`${path}.failed`)}>
              {translate(tile.failed)}
            </span>
          )}
        </span>
      )}
    </>
  );
}

function BranchRunSaid({ tile, path }: { readonly tile: BranchTile; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <>
      {tile.byTheCi !== null && (
        <span class="blurb" {...shownAt(`${path}.byTheCi`)}>
          {translate(tile.byTheCi)}
        </span>
      )}
      {tile.none !== null && (
        <span class="blurb" {...shownAt(`${path}.none`)}>
          {translate(tile.none)}
        </span>
      )}
      {tile.go !== null && (
        <span class="go" {...shownAt(`${path}.go`)}>
          {translate(tile.go)}
          <span aria-hidden="true">→</span>
        </span>
      )}
    </>
  );
}
