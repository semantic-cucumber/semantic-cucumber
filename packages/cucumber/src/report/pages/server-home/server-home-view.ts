import { failingSaid } from '../../ui/text/failing-said';
import type { MovingGauge, ProjectMove, ServerMoves } from '../../../workspace/history/trends/project-moves';
import type { ProjectChoice } from '../../../workspace/registry/applications/project-choices';
import { catalogText, type CatalogText } from '../../../support/view-text';
import { BOLD, type SentencePart, type TileSentence } from './tile-sentence';
import { spokenDuration } from '../../../model/judgements/project/project-glance';
import { projectHref } from '../shared/page-addresses';
import { signed, signOf } from '../shared/signed-change';

/** How the page says a moment: the day and the hour of a run, the day alone. */
export interface ServerHomeDates {
  readonly moment: (at: Date) => string;
  readonly day: (at: Date) => string;
}

export type TileDrawing =
  | { readonly kind: 'curve'; readonly values: readonly number[] }
  | { readonly kind: 'failures'; readonly named: readonly string[]; readonly more: CatalogText | null }
  | { readonly kind: 'last'; readonly text: CatalogText };

export interface ServerTile {
  readonly name: string;
  readonly path: string;
  readonly application?: string;
  readonly href?: string;
  readonly tone: '' | 'down' | 'stale' | 'quiet';
  readonly figure: CatalogText;
  readonly unit: CatalogText | string;
  readonly sentence: TileSentence;
  readonly drawing: TileDrawing | null;
  readonly open: CatalogText;
}

export interface ServerSection {
  readonly kind: 'rising' | 'watch' | 'recent';
  readonly title: CatalogText;
  readonly note: CatalogText;
  readonly tiles: readonly ServerTile[];
}

/** What the server's home shows, its texts keys of the catalog; the moments it says, formatted, as data. */
export interface ServerHomeView {
  readonly heading: CatalogText | null;
  readonly lede: CatalogText;
  readonly sections: readonly ServerSection[];
  readonly withoutRun: CatalogText | null;
}

const FAILURES_NAMED = 2;
const DAY = 24 * 60 * 60 * 1000;
const SECTIONS = ['rising', 'watch', 'recent'] as const;

export function serverHomeViewOf(
  projects: readonly ProjectChoice[],
  moves: ServerMoves<ProjectChoice> | undefined,
  now: Date,
  dates: ServerHomeDates,
): ServerHomeView {
  const welcome = projects.length > 0 && moves !== undefined;
  return {
    heading: welcome ? catalogText('server.welcome') : null,
    lede: catalogText(projects.length === 0 ? 'server.noProject' : welcome ? 'server.lede' : 'server.choose'),
    sections:
      moves === undefined
        ? []
        : SECTIONS.filter((kind) => moves[kind].length > 0).map((kind) => ({
            kind,
            title: catalogText(`server.${kind}.title`),
            note: catalogText(`server.${kind}.note`),
            tiles: moves[kind].map(({ project, move }) => tileOf(project, move, now, dates)),
          })),
    withoutRun: moves === undefined || moves.withoutRun === 0 ? null : catalogText('server.withoutRun', { count: moves.withoutRun }),
  };
}

function tileOf(project: ProjectChoice, move: ProjectMove, now: Date, dates: ServerHomeDates): ServerTile {
  const href = projectHref(project);
  return {
    name: project.name,
    path: project.path,
    ...(project.application === undefined ? {} : { application: project.application }),
    ...(href === undefined ? {} : { href }),
    tone: move.kind === 'fall' || move.kind === 'failing' ? 'down' : move.kind === 'stale' ? 'stale' : move.kind === 'recent' ? 'quiet' : '',
    ...toldOf(move, now, dates),
    open: catalogText('server.open'),
  };
}

type Told = Pick<ServerTile, 'figure' | 'unit' | 'sentence' | 'drawing'>;

/** A part said after the bold one, a space before it. */
function after(text: CatalogText): SentencePart {
  return { text, spaced: true };
}

function toldOf(move: ProjectMove, now: Date, dates: ServerHomeDates): Told {
  const dayOf = (from: string): string => dates.day(new Date(from));
  switch (move.kind) {
    case 'rise':
    case 'fall':
      return {
        figure: figureOf(move.value),
        unit: '%',
        sentence: { around: pointsShown(move, BOLD, dayOf), bold: catalogText('server.move.pointsFigure', { count: Math.abs(move.change), points: Math.abs(move.change), sign: signOf(move.change) }) },
        drawing: { kind: 'curve', values: move.values },
      };
    case 'grown':
      return {
        figure: figureOf(move.scenarios),
        unit: catalogText('server.figure.scenarios'),
        sentence: [
          { text: catalogText('server.move.grown', { count: move.change, shown: signed(move.change) }), bold: true },
          after(move.from === undefined ? catalogText('server.move.grownTail') : catalogText('server.move.grownTailFrom', { date: dayOf(move.from) })),
        ],
        drawing: { kind: 'curve', values: move.values },
      };
    case 'failing':
      return {
        figure: figureOf(move.passed),
        unit: catalogText('server.figure.green', { total: move.total }),
        sentence: [
          { text: failingSaid(move.failingByStatus), bold: true },
          after(catalogText('server.move.failingTail', { date: dates.moment(move.at) })),
        ],
        drawing: {
          kind: 'failures',
          named: move.failing.slice(0, FAILURES_NAMED),
          more: move.failing.length > FAILURES_NAMED ? catalogText('server.failing.more', { count: move.failing.length - FAILURES_NAMED }) : null,
        },
      };
    case 'stale': {
      const days = Math.floor((now.getTime() - move.at.getTime()) / DAY);
      const failed = move.total - move.passed;
      return {
        figure: figureOf(days),
        unit: catalogText('server.figure.days', { count: days }),
        sentence: [
          { text: catalogText('server.move.stale', { date: dates.day(move.at) }), bold: true },
          after(failed === 0 ? catalogText('server.move.staleGreen') : catalogText('server.move.staleFailed', { count: failed })),
        ],
        drawing: { kind: 'last', text: catalogText('server.stale.last', { passed: move.passed, total: move.total }) },
      };
    }
    case 'recent':
      return {
        figure: figureOf(move.passed),
        unit: catalogText('server.figure.green', { total: move.total }),
        sentence: [{ text: catalogText('server.move.recent', { date: dates.moment(move.at), passed: move.passed, total: move.total, duration: spokenDuration(move.durationMs) }) }],
        drawing: null,
      };
  }
}

/** A gauge's move as a key of the catalog, `change` in its place, over two weeks, or since its history began when that is more recent. */
export function pointsShown(move: { readonly gauge: MovingGauge; readonly from?: string }, change: string, dayOf: (from: string) => string): CatalogText {
  const metric = catalogText(`server.metric.${move.gauge}`);
  return move.from === undefined ? catalogText('server.move.points', { change, metric }) : catalogText('server.move.pointsFrom', { change, metric, date: dayOf(move.from) });
}

function figureOf(value: number): CatalogText {
  return catalogText('server.figure.value', { value });
}
