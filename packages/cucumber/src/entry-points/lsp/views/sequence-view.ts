import path from 'node:path';
import type { Translator } from '../../../i18n';
import type { SequenceStep } from '../../../model/sequence/diagram';
import { isUnnamedActor, type SequenceMessage, type SequenceView as ProjectedSequence } from '../../../model/sequence/sequence-view';
import type { EditorProject } from '../workspace/editor-project';
import type { DetailBlock, Intention, SequenceArrow, SequenceView } from '../protocol';
import { readable, readExchange } from '../runs/run-payloads';
import { featureTextOf, runAtLine } from '../runs/run-at-line';
import type { MeasuredSystem, RunExecution, RunModels } from '../runs/run-models';
import { actorIntention, splitTarget } from './view-texts';

type Detail = SequenceArrow['detail'];

const EFFECT_CHANNELS: Readonly<Record<string, (execution: RunExecution) => readonly MeasuredSystem[] | undefined>> = {
  observed: (execution) => execution.observedEffects,
  consumed: (execution) => execution.consumedQueries,
  silent: (execution) => execution.silentEffects,
};

/**
 * The sequence of a scenario (`file:line`), as the library projected it from the spans of an instrumented run: who
 * takes part, the arrows in the drawing order, what a click on each reveals.
 */
export function sequenceView(project: EditorProject, target: string, runs: RunModels, translate: Translator): SequenceView {
  const [relative, line] = splitTarget(target);
  const file = relative === undefined ? undefined : path.join(project.displayRoot, relative);
  const found = file === undefined ? undefined : runAtLine(runs, project.root, file, featureTextOf(project, file), line);
  const execution = found?.execution;
  const projected = execution?.sequenceView;
  const steps = execution?.sequence?.steps;
  if (found === undefined || execution === undefined || projected === undefined || steps === undefined) return { unavailable: translate('editor.sequence.none') };
  if (projected.messages.length === 0) return { unavailable: translate('editor.sequence.noExchange', { count: projected.technical.length }) };

  const application = projected.participants.find((participant) => participant.kind === 'sut')?.label ?? translate('editor.sequence.application');
  const details = new Map<SequenceMessage, Detail>();
  const detailOf = (message: SequenceMessage) => {
    const known = details.get(message) ?? messageDetail(message, steps[message.step], execution, application, translate);
    details.set(message, known);
    return known;
  };
  const technical = technicalCalls(projected, steps);
  return {
    title: found.scenario.scenario ?? '',
    participants: projected.participants.map((participant) => ({ label: isUnnamedActor(participant) ? translate('sequence.unnamedActor') : participant.label, intention: participantIntention(project, participant.kind, participant.name), shape: participant.kind })),
    arrows: projected.rows.flatMap((row): SequenceArrow[] => {
      const message = projected.messages[row.message];
      if (message === undefined) return [];
      const [from, to] = row.kind === 'return' ? [message.to, message.from] : [message.from, message.to];
      return [{ kind: row.kind, category: message.category, from, to, label: message.label, detail: detailOf(message) }];
    }),
    foot: translate('editor.sequence.foot', { count: projected.messages.length }),
    ...(technical.length === 0 ? {} : { technical: { heading: translate('editor.sequence.technical', { count: technical.length }), calls: technical } }),
  };
}

function participantIntention(project: EditorProject, kind: string, name: string): Intention {
  if (kind === 'actor') return actorIntention(project.kindOf(name));
  return kind === 'sut' ? 'useCase' : 'system';
}

function technicalCalls(projected: ProjectedSequence, steps: readonly SequenceStep[]): string[] {
  return projected.technical.flatMap((call) => {
    const step = steps[call.step];
    return step === undefined ? [] : [`${step.name} ${call.path}`];
  });
}

/** What a click on an arrow shows, the payload that matters to the use case first. */
function messageDetail(message: SequenceMessage, step: SequenceStep | undefined, execution: RunExecution, application: string, translate: Translator): Detail {
  const detail = message.detail;
  switch (detail.kind) {
    case 'entry': {
      const exchange = execution.requests?.[detail.request];
      if (exchange === undefined) break;
      const { request, response } = readExchange(exchange);
      return {
        title: `${message.label} — ${exchange.method} ${exchange.path}`,
        blocks: [
          { heading: translate('editor.sequence.requestOf', { application }), text: request ?? '—' },
          { heading: translate('editor.sequence.responseOf', { application }), text: response ?? '—' },
        ],
      };
    }
    case 'message': {
      const body = step?.attributes?.['messaging.message.body'];
      return {
        title: detail.topic === '' ? message.label : `${message.label} — ${detail.topic}`,
        blocks: [{ heading: translate(detail.direction === 'received' ? 'editor.sequence.eventReceived' : 'editor.sequence.eventEmitted'), text: body === undefined || body === '' ? '—' : readable(String(body)) }],
      };
    }
    case 'rows':
      return { title: message.label, blocks: [{ heading: translate('editor.sequence.rowsWritten', { count: detail.rows.length }), table: rowTable(detail.rows) }] };
    case 'effects': {
      const effects = detail.effects.flatMap((reference) => EFFECT_CHANNELS[reference.channel]?.(execution)?.[reference.index] ?? []);
      if (effects.length > 0) return { title: message.label, blocks: effects.map(effectBlock) };
      break;
    }
    case 'span':
      if (step !== undefined) return spanDetail(step, detail.declared, translate);
  }
  return step === undefined ? { title: message.label, blocks: [{ text: translate('editor.sequence.nothingCaptured') }] } : spanDetail(step, undefined, translate);
}

function spanDetail(step: SequenceStep, declared: { readonly system: string; readonly description: string } | undefined, translate: Translator): Detail {
  const attributes = Object.entries(step.attributes ?? {}).sort(([left], [right]) => left.localeCompare(right));
  const duration = durationOfSpan(step);
  const status = translate('editor.sequence.spanStatus', { status: step.status }) + (duration === undefined ? '' : ` · ${duration.toFixed(1)} ms`);
  const blocks: DetailBlock[] = [
    ...(declared === undefined ? [] : [{ heading: `${declared.system} — ${declared.description}` }]),
    { text: status },
    attributes.length === 0
      ? { text: translate('editor.sequence.attributesOnly') }
      : { table: { columns: [translate('editor.sequence.attribute'), translate('editor.sequence.value')], rows: attributes.map(([key, value]) => [key, String(value)]) } },
  ];
  return { title: `${step.category} · ${step.name}${step.target === undefined ? '' : ` — ${step.target}`}`, blocks };
}

function effectBlock(effect: MeasuredSystem): DetailBlock {
  return { heading: effect.systemKey ?? effect.system, text: (effect.samples ?? []).map(readable).join('\n\n') };
}

function rowTable(rows: readonly Record<string, unknown>[]): NonNullable<DetailBlock['table']> {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const cell = (value: unknown) => (value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));
  return { columns, rows: rows.map((row) => columns.map((column) => cell(row[column]))) };
}

function durationOfSpan(step: SequenceStep): number | undefined {
  try {
    return Number(BigInt(step.endUnixNano) - BigInt(step.startUnixNano)) / 1e6;
  } catch {
    return undefined;
  }
}
