import type { ProjectHomeView, ReportTile, RunTile } from '../project-home-view';
import { ProjectRuns } from '../runs/ProjectRuns';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';

/** What a project's home offers to open and to do: the reports of each branch's run, or its one report; then its run. */
export function ProjectReports({ home, hidden, onRun }: { readonly home: ProjectHomeView; readonly hidden: boolean; readonly onRun: () => void }) {
  return (
    <>
      {home.runs !== null && <ProjectRuns runs={home.runs} hidden={hidden} />}
      <ProjectTiles report={home.reportTile} run={home.runTile} hidden={hidden} onRun={onRun} />
    </>
  );
}

/** The tiles of a project's home: its last report, or what an analysis says before a first run, unless the reports of each branch show; and its run, served. */
export function ProjectTiles({
  report,
  run,
  hidden,
  onRun,
}: {
  readonly report: ReportTile | null;
  readonly run: RunTile | null;
  readonly hidden: boolean;
  readonly onRun: () => void;
}) {
  const { translate } = usePageContext();
  return (
    <div class="tiles" id="tiles" hidden={hidden}>
      {report !== null && <ReportTileLink report={report} />}
      {run !== null && (
        <button type="button" class="tile action" id="runTile" onClick={onRun}>
          <span class="title" id="runTitle" {...shownAt('runTile.title')}>
            {translate(run.title)}
          </span>
          <span class="blurb" {...shownAt('runTile.blurb')}>
            {translate(run.blurb)}
          </span>
          <span class="go" {...shownAt('runTile.go')}>
            {translate(run.go)}
            <span aria-hidden="true">▶</span>
          </span>
        </button>
      )}
    </div>
  );
}

function ReportTileLink({ report }: { readonly report: ReportTile }) {
  const { translate } = usePageContext();
  return (
    <a class="tile" id={report.kind === 'execution' ? 'execTile' : 'analysisTile'} href={report.href}>
      <span class="title" {...shownAt('reportTile.title')}>
        {translate(report.title)}
      </span>
      {report.kind === 'execution' && report.run !== null && (
        <span class="tile-run" {...shownAt('reportTile.run')}>
          {translate(report.run)}
        </span>
      )}
      <span class="blurb" {...shownAt('reportTile.blurb')}>
        {translate(report.blurb)}
      </span>
      <span class="go" {...shownAt('reportTile.go')}>
        {translate(report.go)}
        <span aria-hidden="true">→</span>
      </span>
    </a>
  );
}
