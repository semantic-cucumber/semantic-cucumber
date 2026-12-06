import { filled, type Mode, type Phase, type Procedure, type Step, type StepKind, type StepPace } from './procedure';

const KIND_LABELS: Readonly<Record<StepKind, string>> = {
  auto: 'automatique',
  confirm: 'vous confirmez, puis l’assistant exécute',
  manual: 'à faire vous-même',
};

const PLACE_LABELS: Readonly<Record<Step['where'], string>> = {
  lib: 'dépôt de travail de la lib',
  public: 'dépôt public de la lib',
  extension: 'dépôt de l’extension',
  site: 'dépôt du site',
  website: 'dépôt public du site',
  tutorials: 'dossier des tutoriels',
  web: 'navigateur',
};

const PACE_LABELS: Readonly<Record<StepPace, string>> = {
  free: 'Ensuite, pause possible.',
  hour: 'Ensuite, enchaîner dans l’heure.',
  day: 'Ensuite, finir le jour même.',
};

function paceLine(step: Step): string {
  return [PACE_LABELS[step.pace], step.paceWhy].filter((part) => part !== undefined).join(' ');
}

/** A step as the console shows it: its place in the procedure, why it comes now, and what it does or asks. */
export function stepLines(step: Step, position: { readonly index: number; readonly total: number }, values: Readonly<Record<string, string>>): string[] {
  const fill = (text: string): string => filled(text, values);
  return [
    `── ${position.index}/${position.total} · ${fill(step.title)}`,
    `   ${KIND_LABELS[step.kind]} · ${PLACE_LABELS[step.where]}${step.irreversible === true ? ' · irréversible' : ''}`,
    `   ${paceLine(step)}`,
    '',
    ...wrapped(fill(step.why)).map((line) => `   ${line}`),
    ...(step.instructions ?? []).flatMap((instruction, index) => ['', ...wrapped(`${index + 1}. ${fill(instruction)}`).map((line) => `   ${line}`)]),
    ...(step.commands.length === 0 ? [] : ['', ...step.commands.map((command) => `   $ ${fill(command)}`)]),
  ];
}

export function phaseLines(phase: Phase, values: Readonly<Record<string, string>>): string[] {
  return ['', `═══ ${filled(phase.title, values)}`, ...wrapped(filled(phase.intro, values)).map((line) => `    ${line}`), ''];
}

/** What a mode is, said once at its start. */
export function modeLines(mode: Mode): string[] {
  if (mode === 'tour') return ['Visite de la publication : rien n’est exécuté, rien n’est écrit. Entrée pour avancer, q pour sortir.'];
  if (mode === 'rehearsal') return ['Répétition : les étapes locales s’exécutent pour de vrai, dans des dossiers à part. Rien n’est poussé, publié, supprimé ni déployé.'];
  return ['Publication : chaque étape irréversible attend votre « oui ». La progression est gardée, l’assistant reprend où il s’est arrêté.'];
}

/** The whole procedure in Markdown, the document read before a release. */
export function procedureMarkdown(procedure: Procedure, values: Readonly<Record<string, string>>): string {
  const fill = (text: string): string => filled(text, values);
  let index = 0;
  const total = procedure.phases.reduce((count, phase) => count + phase.steps.length, 0);
  const sections = procedure.phases.map((phase) =>
    [
      `## ${fill(phase.title)}`,
      '',
      fill(phase.intro),
      ...phase.steps.map((step) => {
        index += 1;
        return [
          '',
          `### ${index}/${total} · ${fill(step.title)}`,
          '',
          `*${KIND_LABELS[step.kind]} · ${PLACE_LABELS[step.where]}${step.irreversible === true ? ' · irréversible' : ''}*`,
          '',
          `**${paceLine(step)}**`,
          '',
          fill(step.why),
          ...(step.instructions === undefined ? [] : ['', ...step.instructions.map((instruction, position) => `${position + 1}. ${fill(instruction)}`)]),
          ...(step.commands.length === 0 ? [] : ['', '```bash', ...step.commands.map(fill), '```']),
        ].join('\n');
      }),
    ].join('\n'),
  );
  return [`# Publier semantic-cucumber ${fill('{version}')}`, '', 'Généré par `npm run release -- --print` depuis `tools/release/guide/procedure.json`.', '', ...sections].join('\n\n').replace(/\n{3,}/g, '\n\n');
}

function wrapped(text: string, width = 100): string[] {
  return text.split(' ').reduce<string[]>((lines, word) => {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= width) return [...lines.slice(0, -1), `${last} ${word}`];
    return [...lines, word];
  }, []);
}
