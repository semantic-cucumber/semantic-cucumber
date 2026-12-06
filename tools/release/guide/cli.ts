/**
 * The release, step by step:
 *   npm run release -- --tour        every step explained, nothing played
 *   npm run release -- --rehearsal   the local steps played for real in folders of their own, nothing pushed or published
 *   npm run release                  the release; it keeps its progress and starts again where it stopped
 *   npm run release -- --print       the procedure in Markdown
 * Options: --version <x.y.z> (0.1.0 by default), --from <step id> to play again from a step.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { keepsProgress, startingValues } from './guide-values';
import { filled, handlingOf, procedureOf, type Mode, type Step } from './procedure';
import { placesOf, rehearsalPlaces, type Places } from './places';
import { modeLines, phaseLines, procedureMarkdown, stepLines } from './step-text';

interface Progress {
  readonly done: string[];
  readonly values: Record<string, string>;
}

const argv = process.argv.slice(2);
const option = (name: string): string | undefined => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const mode: Mode = argv.includes('--tour') ? 'tour' : argv.includes('--rehearsal') ? 'rehearsal' : 'release';
const procedure = procedureOf();
const basePlaces = placesOf();
const places = mode === 'rehearsal' ? rehearsalPlaces(basePlaces) : basePlaces;
const progressFile = path.join(basePlaces.lib, '.release', `${mode}.json`);
const progress = readProgress();
const askedVersion = option('--version');
const values = startingValues({ mode, places, saved: progress.values, ...(askedVersion === undefined ? {} : { askedVersion }) });

if (argv.includes('--print')) {
  console.log(procedureMarkdown(procedure, values));
} else {
  await guide();
}

async function guide(): Promise<void> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  terminal.on('close', () => {
    console.log('\n   Entrée fermée : arrêt. La progression est gardée.');
    process.exit(0);
  });
  const steps = procedure.phases.flatMap((phase) => phase.steps.map((step) => ({ phase, step })));
  const from = option('--from');
  const start = from === undefined ? 0 : steps.findIndex(({ step }) => step.id === from);
  if (start < 0) throw new Error(`No step ${from}: ${steps.map(({ step }) => step.id).join(', ')}`);
  modeLines(mode).forEach((line) => console.log(line));
  let shownPhase: unknown;
  for (const [index, { phase, step }] of steps.entries()) {
    if (index < start || (from === undefined && progress.done.includes(step.id))) continue;
    if (phase !== shownPhase) phaseLines(phase, values).forEach((line) => console.log(line));
    shownPhase = phase;
    stepLines(step, { index: index + 1, total: steps.length }, values).forEach((line) => console.log(line));
    const carriedOn = await play(step, terminal);
    if (!carriedOn) break;
  }
  terminal.removeAllListeners('close');
  terminal.close();
}

/** Plays a step as the mode wants it; false stops the guide. */
async function play(step: Step, terminal: ReturnType<typeof createInterface>): Promise<boolean> {
  const handling = handlingOf(step, mode);
  if (handling === 'show') return (await terminal.question('\n   [Entrée] suivante, [q] sortir › ')).trim() !== 'q';
  if (handling === 'simulate') {
    console.log(`\n   (répétition : ${step.kind === 'manual' ? 'à faire le jour de la publication' : 'non exécuté'})\n`);
    return true;
  }
  await askValues(step, terminal);
  if (handling === 'ask-author' && !(await authorAgrees(step, terminal))) return false;
  if (!runCommands(step)) {
    console.log(`\n   L’étape « ${step.id} » a échoué. Corrigez, puis reprenez : npm run release -- ${mode === 'rehearsal' ? '--rehearsal ' : ''}--from ${step.id}`);
    return false;
  }
  saveProgress({ done: [...new Set([...progress.done, step.id])], values: progress.values });
  console.log('   ✓ fait\n');
  return true;
}

async function authorAgrees(step: Step, terminal: ReturnType<typeof createInterface>): Promise<boolean> {
  const question = step.kind === 'manual' ? '\n   Fait ? [oui] pour continuer, [non] pour s’arrêter ici › ' : '\n   Exécuter ces commandes ? Tapez [oui] pour exécuter, [non] pour s’arrêter ici › ';
  const answer = (await terminal.question(question)).trim().toLowerCase();
  if (answer === 'oui') return true;
  console.log(`   Arrêt. Pour reprendre à cette étape : npm run release -- --from ${step.id}`);
  return false;
}

async function askValues(step: Step, terminal: ReturnType<typeof createInterface>): Promise<void> {
  for (const ask of step.asks ?? []) {
    if (values[ask.key] !== undefined) continue;
    const answer = (await terminal.question(`   ${ask.question}${ask.default === undefined ? '' : ` [${ask.default}]`} › `)).trim();
    values[ask.key] = answer === '' ? (ask.default ?? '') : answer;
    progress.values[ask.key] = values[ask.key]!;
    saveProgress(progress);
  }
}

function runCommands(step: Step): boolean {
  const cwd = folderOf(step.where, places);
  for (const command of step.commands.map((text) => filled(text, values))) {
    console.log(`\n   $ ${command}`);
    const result = spawnSync('bash', ['-o', 'pipefail', '-c', command], { cwd, stdio: 'inherit' });
    if (result.status !== 0) return false;
  }
  return true;
}

function folderOf(where: Step['where'], from: Places): string {
  const folders: Readonly<Record<Step['where'], string>> = {
    lib: from.lib,
    public: from.publicRepository,
    extension: from.extension,
    publicExtension: from.publicExtension,
    site: from.site,
    website: from.website,
    tutorials: values['tutorials']!,
    web: from.lib,
  };
  return folders[where];
}

function readProgress(): Progress {
  if (!keepsProgress(mode) || argv.includes('--print') || !fs.existsSync(progressFile)) return { done: [], values: {} };
  return JSON.parse(fs.readFileSync(progressFile, 'utf8')) as Progress;
}

function saveProgress(next: Progress): void {
  progress.done.splice(0, progress.done.length, ...next.done);
  if (!keepsProgress(mode)) return;
  fs.mkdirSync(path.dirname(progressFile), { recursive: true });
  fs.writeFileSync(progressFile, `${JSON.stringify({ done: progress.done, values: { ...progress.values, version: values['version'] } }, null, 2)}\n`);
}
