import fs from 'node:fs';
import path from 'node:path';

const MUTATION_PREFIX = '__mutation-';
const BACKUP_SUFFIX = '.before-mutation';

/** The scenario's feature, found by its name among the suite's features. */
export function featureFileOf(featuresFolder: string, scenarioName: string): string {
  const declaring = new RegExp(`^\\s*Scenario(?: Outline)?:\\s*${escapeRegExp(scenarioName)}\\s*$`, 'm');
  const found = featureFiles(featuresFolder).filter((file) => declaring.test(fs.readFileSync(file, 'utf8')));
  if (found.length !== 1) {
    const problem = found.length === 0 ? 'No feature declares' : `Several features declare (${found.join(', ')})`;
    throw new Error(`${problem} the scenario "${scenarioName}" under ${featuresFolder}.`);
  }
  return found[0]!;
}

/**
 * Writes a mutated pair beside the feature it comes from: same folder, so the same domain in the report.
 * The name keeps it out of git and tells it apart from the suite's own features.
 */
export function writePairBeside(featureFile: string, id: string, text: string): string {
  const destination = path.join(path.dirname(featureFile), `${MUTATION_PREFIX}${id}.feature`);
  fs.writeFileSync(destination, text);
  return destination;
}

/**
 * Replaces a file for one run; what it held comes back with `restore`, and survives a crash in a backup, which the
 * next replacement puts back first: backing up the replaced text would lose the original.
 */
export function replaceForOneRun(file: string, text: string): { restore(): void } {
  const backup = `${file}${BACKUP_SUFFIX}`;
  if (fs.existsSync(backup)) fs.renameSync(backup, file);
  fs.copyFileSync(file, backup);
  fs.writeFileSync(file, text);
  return {
    restore() {
      fs.copyFileSync(backup, file);
      fs.rmSync(backup);
    },
  };
}

/**
 * A feature copied under the same name into a folder of its own, for one run: two files of one name.
 * The folder's name keeps it out of git and lets a killed play's leftover be found.
 */
export function twinForOneRun(featureFile: string, id: string): { restore(): void } {
  const folder = path.join(path.dirname(featureFile), `${MUTATION_PREFIX}${id}`);
  fs.mkdirSync(folder, { recursive: true });
  fs.copyFileSync(featureFile, path.join(folder, path.basename(featureFile)));
  return {
    restore() {
      fs.rmSync(folder, { recursive: true, force: true });
    },
  };
}

/** A feature copied to the root of the features for one run: a domain named after the project gathers what lies there. */
export function copyToTheRootForOneRun(featureFile: string, featuresFolder: string, id: string): { restore(): void } {
  const copy = path.join(featuresFolder, `${MUTATION_PREFIX}${id}-${path.basename(featureFile)}`);
  fs.copyFileSync(featureFile, copy);
  return {
    restore() {
      fs.rmSync(copy, { force: true });
    },
  };
}

/**
 * What a previous play left behind when it was killed: its pairs and twins are removed, its backups put back.
 * Called before anything is written — a leftover mutant would be played as part of the suite.
 */
export function cleanLeftovers(folder: string): string[] {
  const cleaned: string[] = [];
  for (const twins of mutationFolders(folder)) {
    fs.rmSync(twins, { recursive: true, force: true });
    cleaned.push(twins);
  }
  for (const file of allFiles(folder)) {
    if (path.basename(file).startsWith(MUTATION_PREFIX)) {
      fs.rmSync(file);
      cleaned.push(file);
    } else if (file.endsWith(BACKUP_SUFFIX)) {
      fs.renameSync(file, file.slice(0, -BACKUP_SUFFIX.length));
      cleaned.push(file);
    }
  }
  return cleaned;
}

function mutationFolders(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    const full = path.join(folder, entry.name);
    return entry.name.startsWith(MUTATION_PREFIX) ? [full] : mutationFolders(full);
  });
}

function featureFiles(folder: string): string[] {
  return allFiles(folder).filter((file) => file.endsWith('.feature') && !file.split(path.sep).some((part) => part.startsWith(MUTATION_PREFIX)));
}

function allFiles(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? allFiles(full) : [full];
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
