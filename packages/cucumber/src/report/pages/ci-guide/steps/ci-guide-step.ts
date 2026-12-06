import path from 'node:path';
import { pipelineFileOf } from '../../../../workspace/sharing/ci/ci-guide';
import type { CiForge } from '../../../../workspace/sharing/ci/ci-wiring';

/** The repository's pipeline as its folder names it: the full path would bury the file's name, kept for the tooltip. */
export function shortPipelineFile(root: string, forge: CiForge): string {
  return `${path.basename(root)}/${pipelineFileOf(forge)}`;
}
