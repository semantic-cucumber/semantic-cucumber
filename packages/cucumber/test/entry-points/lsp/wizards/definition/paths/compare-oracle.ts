import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { definitionWizardOn, projectAt } from './explored-starts';
import { EXPLORED_PROJECTS } from './starts';
import { forgetInitialisedTutorial, initialisedTutorial } from './initialised-tutorial';
import { importsOf, shapeOf, type DefinitionShape } from './definition-shape';
import type { EditorProject } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import { outputDirectory } from './bench-output';

await initialisedTutorial();

const translate = createTranslator(CATALOGS.en, 'en');
const OUT = outputDirectory('compare-oracle.ts');

interface Example {
  readonly id: string;
  readonly case: string;
  readonly project: string;
  readonly scenario: readonly string[];
  readonly choices: readonly {
    readonly question: string;
    readonly answer: string;
  }[];
}

interface Expected {
  readonly id: string;
  readonly definitionCode: string;
  readonly imports?: readonly {
    readonly names: readonly string[];
    readonly from: string;
  }[];
  readonly otherFiles?: readonly string[];
  readonly confidence?: string;
  readonly notes?: string;
  readonly pattern?: string;
}

interface Catalogued {
  readonly project: string;
  readonly scenario: readonly string[];
  readonly choices: readonly {
    readonly question: string;
    readonly answer: string;
  }[];
  readonly answers: readonly (readonly [string, string])[];
}

const sameRun = (first: Pick<Example, 'project' | 'scenario' | 'choices'>) =>
  JSON.stringify([first.project, first.scenario, first.choices.map((choice) => [choice.question, choice.answer])]);

const catalogued = new Map((JSON.parse(fs.readFileSync(path.join(OUT, 'cases.json'), 'utf8')) as Catalogued[]).map((entry) => [sameRun(entry), entry]));
const projects = new Map<string, EditorProject>();
const projectNamed = (name: string) => {
  if (!projects.has(name)) projects.set(name, projectAt(EXPLORED_PROJECTS.find((explored) => explored.name === name)!.directory));
  return projects.get(name)!;
};

/** What differs between two shapes, a line each; nothing when the structure is the same. */
function differences(generated: DefinitionShape | undefined, expected: DefinitionShape | undefined): string[] {
  if (expected === undefined) return ['expected code unreadable'];
  if (generated === undefined) return ['generated code unreadable'];
  const found: string[] = [];
  if (generated.builder !== expected.builder) found.push(`builder: ${generated.builder} ≠ expected ${expected.builder}`);
  if ((generated.pattern ?? '') !== (expected.pattern ?? '')) found.push(`pattern: «${generated.pattern}» ≠ expected «${expected.pattern}»`);
  if (JSON.stringify(generated.builderValues) !== JSON.stringify(expected.builderValues))
    found.push(`builder arguments: ${JSON.stringify(generated.builderValues)} ≠ expected ${JSON.stringify(expected.builderValues)}`);
  if (generated.builderCallbacks.length !== expected.builderCallbacks.length)
    found.push(`builder callbacks: ${generated.builderCallbacks.length} ≠ expected ${expected.builderCallbacks.length}`);
  const methods = (shape: DefinitionShape) => shape.chain.map((call) => `${call.negated ? 'not.' : ''}${call.method}`).join(' ');
  if (methods(generated) !== methods(expected)) {
    found.push(`chain: ${methods(generated) || '(none)'} ≠ expected ${methods(expected) || '(none)'}`);
    return found;
  }
  generated.chain.forEach((call, index) => {
    const wanted = expected.chain[index]!;
    if (call.values[0] !== wanted.values[0]) found.push(`target of ${call.method}: ${call.values[0]} ≠ expected ${wanted.values[0]}`);
    if (JSON.stringify(call.values.slice(1)) !== JSON.stringify(wanted.values.slice(1)))
      found.push(`other arguments of ${call.method}: ${JSON.stringify(call.values.slice(1))} ≠ expected ${JSON.stringify(wanted.values.slice(1))}`);
    if (call.callbacks.length !== wanted.callbacks.length)
      found.push(`callbacks of ${call.method}: ${call.callbacks.length} ≠ expected ${wanted.callbacks.length}`);
    else
      call.callbacks.forEach((parameters, at) => {
        if (parameters.length !== wanted.callbacks[at]!.length)
          found.push(`parameters of the callback of ${call.method}: (${parameters.join(', ')}) ≠ expected (${wanted.callbacks[at]!.join(', ')})`);
      });
  });
  return found;
}

/** The names expected imported that the file written does not import, or imports from elsewhere. */
function importDifferences(written: string, expected: Expected['imports']): string[] {
  const imported = importsOf(written);
  return (expected ?? []).flatMap(({ names, from }) =>
    names.flatMap((name) => {
      const modules = [...imported].filter(([, imports]) => imports.has(name)).map(([module]) => module);
      if (modules.length === 0) return [`import missing: ${name} (expected from ${from})`];
      return modules.some((module) => path.posix.normalize(module) === path.posix.normalize(from))
        ? []
        : [`import of ${name} from ${modules.join(', ')} ≠ expected ${from}`];
    }),
  );
}

const report: unknown[] = [];
for (const group of ['given', 'when', 'then-back', 'then-front']) {
  const oracleFile = path.join(OUT, 'oracle', `${group}.json`);
  if (!fs.existsSync(oracleFile)) continue;
  const oracle = JSON.parse(fs.readFileSync(oracleFile, 'utf8')) as {
    examples: Expected[];
  };
  const examples = new Map(
    (JSON.parse(fs.readFileSync(path.join(OUT, `examples-${group}.json`), 'utf8')) as Example[]).map((example) => [example.id, example]),
  );
  for (const expected of oracle.examples) {
    const example = examples.get(expected.id);
    const entry = example === undefined ? undefined : catalogued.get(sameRun(example));
    if (example === undefined || entry === undefined) {
      report.push({
        id: expected.id,
        group,
        problem: 'example not found again',
      });
      continue;
    }
    const project = projectNamed(example.project);
    const explored = EXPLORED_PROJECTS.find((candidate) => candidate.name === example.project)!;
    const start = explored.starts.find(
      (candidate) => [...candidate.before, candidate.step].join('\n') === example.scenario.filter((line) => !line.trim().startsWith('|')).join('\n'),
    )!;
    const walk = definitionWizardOn(project, start, translate).walk(entry.answers);
    const code = walk.preview?.code ?? '';
    const definitionFile = walk.files?.[0];
    const differing = differences(shapeOf(code), shapeOf(expected.definitionCode));
    const imports = definitionFile === undefined ? ['no file written'] : importDifferences(definitionFile.after, expected.imports);
    report.push({
      id: expected.id,
      group,
      case: example.case,
      project: example.project,
      step: example.scenario.at(-1),
      choices: example.choices,
      confidence: expected.confidence,
      differences: differing,
      imports,
      generated: code,
      expected: expected.definitionCode,
      expectedNotes: expected.notes,
      expectedOtherFiles: expected.otherFiles,
      generatedFiles: (walk.files ?? []).map((file) => `${file.created ? 'created' : 'changed'} ${file.path}: ${file.why}`),
      definitionFile: definitionFile === undefined ? undefined : fileURLToPath(definitionFile.uri),
    });
  }
}
fs.writeFileSync(path.join(OUT, 'comparison.json'), JSON.stringify(report, null, 1));
console.log(report.length, 'examples compared');
await forgetInitialisedTutorial();
