import path from 'node:path';
import { shownPath } from '../../../../configuration/project/shown-path';
import { nodeOnPath, portHolder } from '../../environment/system-probes';
import type { FailureSources } from './failed-step';
import { logFileTail } from './log-tail';
import type { NodeOrigin } from './run-failure';

export function failureSourcesOf(nodeFrom: NodeOrigin): FailureSources {
  return {
    nodeFrom,
    tail: logFileTail,
    nodeOnPath: () => nodeOnPath(),
    portHolder,
    shownPath: (file) => shownPath(file),
    fileName: (file) => path.basename(file),
  };
}
