import fs from 'node:fs';
import { isFrontModel } from '../../../model/judgements/application/http-links';
import { reportModelOf } from '../../../model/facts/run/frozen-model';

/** Whether the model a run froze is a front's; unknown when it cannot be read. */
export function frontOfModel(modelFile: string): boolean | undefined {
  try {
    return isFrontModel(reportModelOf(JSON.parse(fs.readFileSync(modelFile, 'utf8')), modelFile));
  } catch {
    return undefined;
  }
}
