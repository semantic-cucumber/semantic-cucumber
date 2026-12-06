import fs from 'node:fs';
import { userProjects } from '../../packages/cucumber/src/workspace/registry/user-registry';
import { frozenFilesBeside, readFrozenModel } from '../../packages/cucumber/src/model/judgements/project/project-glance';
import { renderFromModel, renderReportV2 } from '../../packages/cucumber/src/report/pages/run-report/document/render-report';
import { check } from '../../packages/cucumber/src/model/check';
import { loadRunConfig } from '../../packages/cucumber/src/configuration/project/run-config';
import { httpRoutesFrom, routesSourceOf } from '../../packages/cucumber/src/model/facts/project/route-inventory';
import { readRunAssets, readRunFile } from '../../packages/cucumber/src/model/facts/run/run-file';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import type { ProjectLaunch } from '../../packages/cucumber/src/workspace/registry/project-launch';
import { modelOfPage } from '../report-mutations/served-project';
import { differencesBetween, differencesByBranch } from './json-diff';

// Run through vite-node (`npx vite-node --config vitest.config.ts tools/report-paths/cli.ts <project folder>…`): the report
// imports its HTML template as text, which only the Vitest configuration teaches.
function registeredLaunch(folder: string): ProjectLaunch {
  const registry = JSON.parse(fs.readFileSync(userProjects().file, 'utf8')) as { projects: { launch?: ProjectLaunch }[] };
  const launch = registry.projects.map((project) => project.launch).find((candidate) => candidate?.path === folder);
  if (launch === undefined) throw new Error(`No registered launch for ${folder}`);
  return launch;
}

function rebuiltPage(launch: ProjectLaunch): string {
  const http = httpRoutesFrom(routesSourceOf(launch.path, launch.root, launch.httpRoutes), launch.httpExclude, loadRunConfig(launch.path).domainTags);
  return renderReportV2(check({ root: launch.root, features: launch.features, steps: launch.steps }), launch.root, http, readRunFile(launch.runFile), readRunAssets(launch.runFile), undefined, { gitAddress: '/git' });
}

function compare(folder: string): void {
  const launch = registeredLaunch(folder);
  const files = frozenFilesBeside(launch.runFile, launch.name);
  const rebuilt = modelOfPage(rebuiltPage(launch));
  const frozen = modelOfPage(renderFromModel(readFrozenModel(files) as ReportModel));
  const differences = differencesBetween(rebuilt, frozen);
  console.log(`\n${launch.name} — run ${fs.statSync(files.run).mtime.toISOString()}, model ${fs.statSync(files.model).mtime.toISOString()}`);
  console.log(differences.length === 0 ? '  same model' : `  ${differences.length} differences`);
  for (const { branch, count, paths } of differencesByBranch(differences)) {
    console.log(`  ${branch}: ${count}`);
    for (const path of paths.slice(0, 8)) console.log(`    ${path}`);
    if (paths.length > 8) console.log(`    … ${paths.length - 8} more paths`);
  }
  if (process.env.REPORT_PATHS_DETAIL !== undefined) for (const difference of differences.slice(0, 40)) console.log(JSON.stringify(difference).slice(0, 400));
}

for (const folder of process.argv.slice(2)) compare(folder);
