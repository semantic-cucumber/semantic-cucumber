import type { MessageKey } from '../../../../../i18n/catalogs';
import type { ArrowProof, Mismatch, ReceiverProof } from '../../../../../model/judgements/application/arrow-proof';
import { listed, catalogText, type ViewText, type CatalogText } from '../../../../../support/view-text';

/** An event arrow's proof as its panel tells it: the sentence that sums it up, then its receiver's scenarios by use case. */
export interface EventProofView<Text = ViewText> {
  readonly level: string;
  readonly reliability: Text;
  readonly method: Text;
  readonly said: Text;
  /** The emitter's run sent it attributed to no use case only: none of its scenarios checks it. */
  readonly unattributed?: Text;
  readonly groups: readonly {
    readonly useCase: string;
    readonly credible: boolean;
    readonly scenarios: readonly {
      readonly index: number;
      readonly title: string;
      readonly status: string;
      readonly note: Text;
      readonly differences: readonly { readonly path: string; readonly said: Text }[];
      readonly received?: string;
      readonly nearest?: string;
      readonly differs: readonly string[];
    }[];
  }[];
}

/** An arrow's proof as its panel tells it: the sentence that sums it up, then its receiver's scenarios by use case. */
export function eventProofOf(proof: ArrowProof): EventProofView {
  const ends = { from: proof.fromService, to: proof.toService };
  const credible = proof.receivers.filter((receiver) => receiver.status === 'credible').length;
  const said =
    proof.level === 'content'
      ? catalogText('exchange.proof.content', { ...ends, count: credible, total: proof.receivers.length })
      : proof.level === 'name'
        ? catalogText('exchange.proof.name', ends)
        : catalogText(proof.missing === 'published' ? 'exchange.proof.unjudged.published' : 'exchange.proof.unjudged.received', ends);
  const useCases = [...new Set(proof.receivers.map(useCaseOf))];
  const ordered = useCases.flatMap((useCase) => proof.receivers.filter((receiver) => useCaseOf(receiver) === useCase));
  const groups = useCases.map((useCase) => {
    const scenarios = ordered.filter((receiver) => useCaseOf(receiver) === useCase);
    return {
      useCase,
      credible: scenarios.some((scenario) => scenario.status === 'credible'),
      scenarios: scenarios.map((scenario) => ({
        index: ordered.indexOf(scenario),
        title: scenario.title,
        status: scenario.status,
        note: noteOf(scenario, proof.fromService),
        differences: scenario.mismatches.map((mismatch) => ({ path: mismatch.path, said: mismatchSaid(mismatch, proof.fromService) })),
        ...(scenario.received === undefined ? {} : { received: scenario.received }),
        ...(scenario.nearest === undefined ? {} : { nearest: scenario.nearest }),
        differs: scenario.mismatches.map((mismatch) => mismatch.path),
      })),
    };
  });
  return {
    level: proof.level,
    reliability: catalogText(`exchange.proof.level.${proof.level}`),
    method: catalogText(proof.level === 'content' ? 'exchange.proof.method.content' : 'exchange.proof.method.name'),
    said,
    ...(proof.unattributed === undefined ? {} : { unattributed: catalogText('exchange.proof.unattributed', { from: proof.fromService, count: proof.unattributed }) }),
    groups,
  };
}

function useCaseOf(receiver: ReceiverProof): string {
  return receiver.useCases.join(' + ');
}

/** What a scenario was fed and why it was sent, its differences told apart: they fold in a panel of their own. */
function noteOf(receiver: ReceiverProof, from: string): ViewText {
  const prepared = receiver.step === undefined ? [] : [catalogText('exchange.proof.prepared', { step: STEP_KEYWORDS[receiver.step] })];
  const parts = [...feedingOf(receiver, from), ...prepared];
  return parts.length === 0 ? '' : listed(parts, 'dots');
}

const STEP_KEYWORDS = { given: 'Given', when: 'When', then: 'Then' } as const;

function feedingOf(receiver: ReceiverProof, from: string): CatalogText[] {
  if (receiver.status === 'credible') return [catalogText('exchange.proof.credible', { from })];
  if (receiver.status === 'unjudged') return [catalogText('exchange.proof.noMessage')];
  return [];
}

function mismatchSaid(mismatch: Mismatch, from: string): CatalogText {
  const values = { path: mismatch.path, from, expected: mismatch.expected ?? '', received: mismatch.received ?? '' };
  return catalogText(mismatchKeyOf(mismatch), values);
}

/** A field null on one side only is a case one suite tests and the other never meets: a use case may refuse a null. */
function mismatchKeyOf(mismatch: Mismatch): MessageKey {
  if (mismatch.kind === 'type' && mismatch.expected === 'null') return 'exchange.proof.type.publishedNull';
  if (mismatch.kind === 'type' && mismatch.received === 'null') return 'exchange.proof.type.receivedNull';
  return `exchange.proof.${mismatch.kind}`;
}
