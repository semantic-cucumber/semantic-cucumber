import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sequenceNotStartedLine, sequenceStartedLine } from '@semantic-cucumber/sequence-format';
import { firstMissingStage, installCommandFor, instrumentedStartCommand, raisedByCompose, sequenceDeclarationLine, suggestedSequenceTrace, type SequenceFacts } from '../../../src/model/sequence/sequence-diagnosis';
import { readSequenceDiagnosis, traceToJoin } from '../../../src/model/sequence/sequence-diagnosis-reader';

const everythingInPlace: SequenceFacts = { declaredTrace: 'reports/sequence.ndjson', packageFound: true, runWritten: true, traceWritten: true, otherSdkStarted: false };

describe('the first step missing on the way to a sequence diagram', () => {
  it('asks to declare the trace when the configuration has none, whatever else is missing', () => {
    expect(firstMissingStage({ ...everythingInPlace, declaredTrace: undefined, runWritten: false, traceWritten: false })).toBe('declare');
  });

  it('asks for a run when the trace is declared and no run was written since', () => {
    expect(firstMissingStage({ ...everythingInPlace, runWritten: false, traceWritten: false })).toBe('run');
  });

  it('says the service does not load the instrumentation when the last run wrote no trace', () => {
    expect(firstMissingStage({ ...everythingInPlace, traceWritten: false })).toBe('instrument');
  });

  it('says the service\'s own SDK kept the instrumentation out when the trace says so, rather than asking to load it', () => {
    expect(firstMissingStage({ ...everythingInPlace, otherSdkStarted: true })).toBe('other-sdk');
  });

  it('says nothing is left to fix when the trace exists and the scenario is not in it', () => {
    expect(firstMissingStage(everythingInPlace)).toBe('untraced');
  });

  it('does not make the package a condition: its absence changes no step', () => {
    expect(firstMissingStage({ ...everythingInPlace, packageFound: false })).toBe('untraced');
  });
});

describe('the declaration offered', () => {
  it('names the trace file in the reports folder of the project', () => {
    expect(suggestedSequenceTrace('reports')).toBe('reports/sequence.ndjson');
    expect(suggestedSequenceTrace('out\\reports')).toBe('out/reports/sequence.ndjson');
  });

  it('writes the line as it goes in the configuration', () => {
    expect(sequenceDeclarationLine('reports/sequence.ndjson')).toBe('"sequenceTrace": "reports/sequence.ndjson"');
  });
});

describe('the commands offered', () => {
  it('installs by yalc while the project takes the library from yalc, the package being on no registry yet', () => {
    expect(installCommandFor(true)).toBe('npx yalc add --dev @semantic-cucumber/otel && npm install');
    expect(installCommandFor(false)).toBe('npm install --save-dev @semantic-cucumber/otel');
  });

  it('knows an environment raised by Docker Compose, either spelling', () => {
    expect(raisedByCompose({ up: 'docker compose --profile integration-tests up -d' })).toBe(true);
    expect(raisedByCompose({ up: 'docker-compose up -d' })).toBe(true);
    expect(raisedByCompose({ start: 'npm start' })).toBe(false);
    expect(raisedByCompose(undefined)).toBe(false);
  });

  it('puts the instrumentation before the entry point of a node start script, and names the entry point otherwise', () => {
    expect(instrumentedStartCommand('node dist/server.js')).toBe('node --import @semantic-cucumber/otel/register dist/server.js');
    expect(instrumentedStartCommand('nest start')).toBe('node --import @semantic-cucumber/otel/register <entry point>');
    expect(instrumentedStartCommand(undefined)).toBe('node --import @semantic-cucumber/otel/register <entry point>');
  });
});

describe('the diagnosis read from a project folder', () => {
  let project: string;
  beforeEach(() => {
    project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sequence-diagnosis-')));
  });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  const runFile = () => path.join(project, 'reports', 'semantic-exec.json');
  const write = (relative: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(project, relative)), { recursive: true });
    fs.writeFileSync(path.join(project, relative), content);
  };
  const declare = () => write('semantic-cucumber.json', JSON.stringify({ sequenceTrace: 'reports/sequence.ndjson' }));

  it('starts at the declaration for a project with no configuration, and offers the line for its reports folder', () => {
    const diagnosis = readSequenceDiagnosis({ projectPath: project, runFile: runFile() });

    expect(diagnosis).toMatchObject({ stage: 'declare', declarationLine: '"sequenceTrace": "reports/sequence.ndjson"' });
  });

  it('names the configuration from the project root: a published report carries no path of the machine', () => {
    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).configFile).toBe('semantic-cucumber.json');
  });

  it('offers the reports folder the run file lives in', () => {
    expect(readSequenceDiagnosis({ projectPath: project, runFile: path.join(project, 'out', 'semantic-exec.json') }).declarationLine).toBe('"sequenceTrace": "out/sequence.ndjson"');
  });

  it('asks for a run once declared, while the run file is absent', () => {
    declare();

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('run');
  });

  it('takes an empty or absent trace after a run as an instrumentation not loaded', () => {
    declare();
    write('reports/semantic-exec.json', '[]');
    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('instrument');

    write('reports/sequence.ndjson', '');
    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('instrument');
  });

  it('takes a trace with content as traced, the scenario alone being absent from it', () => {
    declare();
    write('reports/semantic-exec.json', '[]');
    write('reports/sequence.ndjson', '{"span":1}\n');

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('untraced');
  });

  it('reads the line the instrumentation writes when another SDK held the service', () => {
    declare();
    write('reports/semantic-exec.json', '[]');
    write('reports/sequence.ndjson', sequenceNotStartedLine('sdk-already-started', 41));

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('other-sdk');
  });

  it('forgets another SDK once the service restarted with its instrumentation', () => {
    declare();
    write('reports/semantic-exec.json', '[]');
    write('reports/sequence.ndjson', `${sequenceNotStartedLine('sdk-already-started', 41)}${sequenceStartedLine(42)}`);

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('untraced');
  });

  it('asks for a run again when the run and the trace are older than the declaration', () => {
    write('reports/semantic-exec.json', '[]');
    write('reports/sequence.ndjson', '{"span":1}\n');
    const before = new Date(Date.now() - 60_000);
    fs.utimesSync(runFile(), before, before);
    fs.utimesSync(path.join(project, 'reports', 'sequence.ndjson'), before, before);
    declare();

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('run');
  });

  it("joins the scenarios to the project's declared trace when the formatter is given none, the one given first", () => {
    expect(traceToJoin(undefined, project)).toBeUndefined();

    declare();
    expect(traceToJoin(undefined, project)).toBe('reports/sequence.ndjson');
    expect(traceToJoin('elsewhere.ndjson', project)).toBe('elsewhere.ndjson');
  });

  it('finds the instrumentation package by walking node_modules upward, and reports it absent otherwise', () => {
    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).packageFound).toBe(false);

    write('node_modules/@semantic-cucumber/otel/package.json', '{}');
    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).packageFound).toBe(true);
  });

  it('reads the start script and the way the library comes from the package.json of the project', () => {
    write('package.json', JSON.stringify({ scripts: { start: 'node dist/server.js' }, devDependencies: { '@semantic-cucumber/cucumber': 'file:.yalc/@semantic-cucumber/cucumber' } }));
    write('semantic-cucumber.json', JSON.stringify({ env: { up: 'docker compose up -d app' } }));

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() })).toMatchObject({
      startedByCompose: true,
      startCommand: 'node --import @semantic-cucumber/otel/register dist/server.js',
      installCommand: 'npx yalc add --dev @semantic-cucumber/otel && npm install',
    });
  });

  it('reads a configuration that does not parse as undeclared rather than failing the page', () => {
    write('semantic-cucumber.json', '{ not json');

    expect(readSequenceDiagnosis({ projectPath: project, runFile: runFile() }).stage).toBe('declare');
  });
});
