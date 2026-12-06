import type { MessageKey, Translate } from '../../../i18n';
import { performancesOf, type ScenarioModel } from '../../scenario-model';

export interface Cell {
  /** Sorted. */
  readonly outcomes: readonly string[];
  readonly scenarios: number;
}

export interface Matrix {
  readonly actors: readonly string[];
  readonly actions: readonly string[];
  readonly cells: ReadonlyMap<string, Cell>;
  /** Scenarios yielding neither actor nor action. */
  readonly unmapped: number;
}

export const cellKey = (actor: string, action: string): string => `${actor}|${action}`;

/**
 * Tells what scenarios establish, not what the system allows: an empty cell means no scenario says anything, never
 * "forbidden", or a coverage map would read as a security specification.
 */
export function buildMatrix(models: readonly ScenarioModel[]): Matrix {
  const actors = new Set<string>();
  const actions = new Set<string>();
  const cells = new Map<string, { outcomes: Set<string>; scenarios: number }>();
  let unmapped = 0;

  for (const model of models) {
    const performances = performancesOf(model);
    if (performances.length === 0) {
      if (model.actions.length === 0) unmapped += 1;
      continue;
    }

    for (const { actor, action } of performances) {
      actors.add(actor);
      actions.add(action);

      const key = cellKey(actor, action);
      const cell = cells.get(key) ?? { outcomes: new Set<string>(), scenarios: 0 };
      cell.scenarios += 1;
      for (const outcome of model.outcomes) cell.outcomes.add(outcome);
      cells.set(key, cell);
    }
  }

  return {
    actors: [...actors].sort(),
    actions: [...actions].sort(),
    cells: new Map(
      [...cells].map(([key, cell]) => [
        key,
        { outcomes: [...cell.outcomes].sort(), scenarios: cell.scenarios },
      ]),
    ),
    unmapped,
  };
}

export function formatMatrix(matrix: Matrix, translate: Translate<MessageKey>): string {
  if (matrix.actions.length === 0) {
    return translate('matrix.none');
  }

  const cellText = (actor: string, action: string): string => {
    const key = cellKey(actor, action);
    const cell = matrix.cells.get(key);
    return cell === undefined ? '—' : cell.outcomes.join(' ') || '✓';
  };

  const actionWidth = Math.max(...matrix.actions.map((a) => a.length), 6);
  const widths = matrix.actors.map((actor) =>
    Math.max(actor.length, ...matrix.actions.map((action) => cellText(actor, action).length)),
  );

  const lines = [
    [''.padEnd(actionWidth), ...matrix.actors.map((a, i) => a.padStart(widths[i] ?? 0))].join('  '),
  ];

  for (const action of matrix.actions) {
    lines.push(
      [
        action.padEnd(actionWidth),
        ...matrix.actors.map((actor, i) => cellText(actor, action).padStart(widths[i] ?? 0)),
      ].join('  '),
    );
  }

  lines.push('', translate('matrix.legendNone'));
  if (matrix.unmapped > 0) {
    lines.push(translate('matrix.unmapped', { count: matrix.unmapped }));
  }

  return lines.join('\n');
}
