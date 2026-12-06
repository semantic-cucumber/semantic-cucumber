import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../src/report');

function reportFiles(): string[] {
  return (fs.readdirSync(REPORT, { recursive: true }) as string[]).map((file) => file.split(path.sep).join('/')).sort();
}

function sourcesMatching(pattern: RegExp): string[] {
  return reportFiles().filter((file) => /\.tsx?$/.test(file) && pattern.test(fs.readFileSync(path.join(REPORT, file), 'utf8')));
}

const MOVES_A_NODE = /\.(?:appendChild|append|prepend|insertBefore|replaceChildren|replaceWith)\(/;
const CREATES_A_NODE = /\.createElement(?:NS)?\(/;
const WRITES_MARKUP_AS_TEXT = /\.(?:innerHTML|outerHTML)\s*=[^=]|\.insertAdjacentHTML\(/;

// The detail of a scenario exists once, moved where it is shown: drawing one per host first needs its ids turned into
// classes, which the rework of the page's HTML does.
const LEND_THE_DETAIL_OF_A_SCENARIO = [
  'pages/run-report/back/explorer/page-link/front-detail.ts',
  'pages/run-report/back/explorer/page-link/scenario-lending.ts',
  'shell/navigation/report-navigation.ts',
];

// What Preact does not draw: paths laid over a measured layout, a page rebuilt by rrweb, a map placed by ELK.
const DRAW_OVER_A_MEASURED_GEOMETRY = [
  'pages/application/map/gestures/map-lighting.ts',
  'pages/run-report/back/explorer/screens/scenario/box/box-wires.ts',
  'pages/run-report/back/explorer/screens/scenario/replay/replay-playback.ts',
  'pages/run-report/back/explorer/screens/scenario/replay/replay-stage.ts',
  'pages/run-report/front/captures.ts',
];

describe('the report written in components, without the pieces of its migration', () => {
  it('has no template: no HTML file, no page assembled by replacing placeholders', () => {
    expect(reportFiles().filter((file) => file.endsWith('.html'))).toEqual([]);
    expect(sourcesMatching(/from\s+['"][^'"]+\.html['"]/)).toEqual([]);
    expect(sourcesMatching(/\.replace\(\s*['"`]__[A-Z_]+__/)).toEqual([]);
  });

  it('moves an element the page already holds only to show the detail of a scenario elsewhere', () => {
    const moving = sourcesMatching(MOVES_A_NODE).filter((file) => !CREATES_A_NODE.test(fs.readFileSync(path.join(REPORT, file), 'utf8')));

    expect(moving.filter((file) => !LEND_THE_DETAIL_OF_A_SCENARIO.includes(file))).toEqual([]);
  });

  it('lends the detail of a scenario from these modules alone', () => {
    const lending = sourcesMatching(/\(['"](?:usecaseBox|boxFit|ucScript)['"]\)/).filter((file) =>
      MOVES_A_NODE.test(fs.readFileSync(path.join(REPORT, file), 'utf8')),
    );

    expect(lending).toEqual(LEND_THE_DETAIL_OF_A_SCENARIO);
  });

  it('writes markup as text only where it draws over a geometry Preact does not lay out', () => {
    expect(sourcesMatching(WRITES_MARKUP_AS_TEXT)).toEqual(DRAW_OVER_A_MEASURED_GEOMETRY);
  });
});
