import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { parseConfiguration, withEntryAppended } from './configuration-text';

/**
 * Writes `sequenceTrace` into the project's `semantic-cucumber.json`, creating the file when absent. The file is
 * versioned: the line goes into its text, the rest left as written, so the diff shows that line alone. An
 * unparseable file is refused rather than rewritten, a guess would lose the user's text. Answers the file written.
 */
export function declareSequenceTrace(projectPath: string, trace: string): string {
  const file = path.join(projectPath, CONFIGURATION_FILE);
  const entry = `"sequenceTrace": ${JSON.stringify(trace)}`;
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, `{\n  ${entry}\n}\n`);
    return file;
  }
  const text = fs.readFileSync(file, 'utf8');
  const config = parseConfiguration(file, text);
  fs.writeFileSync(file, 'sequenceTrace' in config ? withEntryReplaced(file, text, entry) : withEntryAppended(text, entry));
  return file;
}

function withEntryReplaced(file: string, text: string, entry: string): string {
  const declared = /"sequenceTrace"\s*:\s*"(?:[^"\\]|\\.)*"/;
  if (!declared.test(text)) throw new Error(`${file} declares a sequenceTrace that is not a path: fix it by hand.`);
  return text.replace(declared, entry);
}
