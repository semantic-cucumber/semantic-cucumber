/// <reference path="./elk-worker.d.ts" />
import type { ElkNode } from 'elkjs/lib/elk-api';
import elkWorker from 'elkjs/lib/elk-worker.min.js';

interface LayoutAnswer {
  readonly data?: ElkNode;
  readonly error?: unknown;
}

interface ElkDispatcher {
  saveDispatch(event: { readonly data: Readonly<Record<string, unknown>> }): void;
}

interface ElkWorker {
  onmessage: (event: { readonly data: LayoutAnswer }) => void;
  readonly dispatcher: ElkDispatcher;
}

const { Worker } = elkWorker as unknown as { readonly Worker: new () => ElkWorker };

/**
 * The graph placed by ELK's layered algorithm, its nodes positioned, its edges routed and their labels set. ELK's
 * public API answers in a promise only because it may run in a web worker; its in-process worker computes at once, so
 * its dispatcher is called directly, and the pages that draw a map stay synchronous. Tied to the pinned version.
 */
export function layeredLayout(graph: ElkNode): ElkNode {
  const worker = new Worker();
  let answer: LayoutAnswer | undefined;
  worker.onmessage = ({ data }) => {
    answer = data;
  };
  worker.dispatcher.saveDispatch({ data: { id: 0, cmd: 'register', algorithms: ['layered'] } });
  worker.dispatcher.saveDispatch({ data: { id: 1, cmd: 'layout', graph, layoutOptions: {}, options: {} } });
  if (answer?.data === undefined) throw new Error(`The map could not be laid out: ${String((answer?.error as Error | undefined)?.message ?? answer?.error)}`);
  return answer.data;
}
