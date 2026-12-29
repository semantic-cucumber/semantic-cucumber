import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { CATALOGS, createTranslator, DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale, type MessageKey, type Translate } from '../../i18n';
import { CodeLensRefreshRequest, createConnection, DidChangeWatchedFilesNotification, ErrorCodes, ResponseError, TextDocuments, TextDocumentSyncKind, type Connection, type InitializeParams, type MessageReader, type MessageWriter } from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { diskSources, editorSources } from '../../analysis/sources/project-sources';
import { resolveIntegrationBase } from '../../configuration/project/integration-base';
import { usableRunConfig } from '../../configuration/project/run-config';
import { actorView } from './views/actor-view';
import { boxView } from './views/box-view';
import { caseBadges } from './runs/case-badges';
import { featureLenses } from './language-features/code-lenses';
import { misplacedActorsImportActions, quickFixes } from './language-features/code-actions';
import { verbChangeActions } from './runs/verb-change-action';
import { neutralValueDiagnostics, preparedValueRename, valueActions, valueRenamed, ValueRenameRefused, type SourceAt } from './language-features/value-actions';
import { completionsAt } from './language-features/completion';
import { composedFeature } from './composer/composed-feature';
import { composerView, composerWrite } from './composer/composer-view';
import { definitionsAt } from './language-features/definition';
import { readDisplaySettings, SHOWS_EVERYTHING, type DisplaySetting, type Shows } from './workspace/display-settings';
import { misplacedActDiagnostics, misplacedActorsImportDiagnostics, miswrittenPageRouteDiagnostics, refusalByRouteDiagnostics, stepDiagnostics } from './language-features/diagnostics';
import { analysedProject } from './workspace/analysed-project';
import type { EditorProject, ResolvedStep } from './workspace/editor-project';
import { featureSummary } from './language-features/feature-summary';
import { hoverAt } from './language-features/hover';
import { newUseCaseCompletion } from './language-features/performed-argument';
import { definitionReferences, identifierAt, useCaseReferences } from './language-features/references';
import { runFindings } from './runs/run-findings';
import { runOutcomes } from './runs/run-outcomes';
import { parseRunModel, reportsOf, RunModels, type RunModel } from './runs/run-models';
import { actorTokens } from './language-features/semantic-tokens';
import { usageLenses } from './language-features/usage-lenses';
import { PROTOCOL_VERSION, SEMANTIC_TOKEN_TYPES, type ActorView, type BoxView, type ComposedScenario, type Range, type ScenarioOutcome, type ScenarioQuery, type SequenceView, type StepDiagnosticCode, type WizardLabels, type WizardMove, type WizardStart } from './protocol';
import { indexScenarios } from './scenarios/scenario-index';
import { searchScenarios } from './scenarios/scenario-search';
import { scenarioTree } from './scenarios/scenario-tree';
import { sequenceView } from './views/sequence-view';
import { settingsView } from './views/settings-view';
import { uriOf } from './workspace/locations';
import { runAtLine } from './runs/run-at-line';
import { UnfinishedWizard, UnknownWizardSession, WizardSessions } from './wizards/wizard-sessions';
import { wizardAt, WizardStartRefused } from './wizards/wizard-start';

const PUBLISH_DELAY_MS = 50;

const SETTING_OF_DIAGNOSTIC: Readonly<Record<StepDiagnosticCode, DisplaySetting>> = {
  undefined: 'featureFiles.undefinedSteps',
  miswrittenInstant: 'featureFiles.undefinedSteps',
  ambiguous: 'featureFiles.undefinedSteps',
  plain: 'dimPlainSteps',
  severalActs: 'featureFiles.severalActs',
};

/** The language server `semantic-cucumber lsp`: the analysis of the lib, served to any editor. */
export function startServer(reader: MessageReader, writer: MessageWriter): Connection {
  const connection = createConnection(reader, writer);
  const documents = new TextDocuments(TextDocument);
  let workspace: EditorWorkspace | undefined;
  let locale: Locale = DEFAULT_LOCALE;
  let translate: Translate<MessageKey> = translatorFor(locale);
  let shows: Shows = SHOWS_EVERYTHING;
  let client: InitializeParams['capabilities'] = {};

  connection.onInitialize((params) => {
    client = params.capabilities;
    const rootUri = params.workspaceFolders?.[0]?.uri ?? params.rootUri;
    if (rootUri !== null && rootUri !== undefined) workspace = new EditorWorkspace(fileURLToPath(rootUri), documents);
    locale = localeOf(params.locale);
    translate = translatorFor(locale);
    return {
      capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        hoverProvider: true,
        definitionProvider: true,
        referencesProvider: true,
        completionProvider: { triggerCharacters: [' '] },
        codeLensProvider: {},
        codeActionProvider: { codeActionKinds: ['quickfix'] },
        renameProvider: { prepareProvider: true },
        inlayHintProvider: true,
        semanticTokensProvider: { legend: { tokenTypes: [...SEMANTIC_TOKEN_TYPES], tokenModifiers: [] }, full: true },
        experimental: { semanticCucumber: { protocol: PROTOCOL_VERSION } },
      },
    };
  });

  connection.onInitialized(() => {
    if (client.workspace?.didChangeWatchedFiles?.dynamicRegistration === true) {
      void connection.client.register(DidChangeWatchedFilesNotification.type, { watchers: [{ globPattern: '**/*.model.json' }] });
    }
    void readSettings();
  });

  // What a setting turns off, the server stops sending; the client is asked to pull again what it already drew.
  const readSettings = async () => {
    if (client.workspace?.configuration !== true) return;
    shows = readDisplaySettings(await connection.workspace.getConfiguration('semanticCucumber'));
    publishSoon();
    if (client.workspace.codeLens?.refreshSupport === true) void connection.sendRequest(CodeLensRefreshRequest.type).catch(() => undefined);
    if (client.workspace.semanticTokens?.refreshSupport === true) connection.languages.semanticTokens.refresh();
    if (client.workspace.inlayHint?.refreshSupport === true) void connection.languages.inlayHint.refresh().catch(() => undefined);
  };
  connection.onDidChangeConfiguration(() => void readSettings());

  const lineOf = (uri: string, line: number): string => (documents.get(uri)?.getText() ?? sourceAt(uri)?.text ?? '').split('\n')[line] ?? '';

  const sourceAt = (uri: string) => (workspace === undefined || !uri.startsWith('file:') ? undefined : sourceOf(workspace.project(), documents.get(uri)?.getText(), uri));

  const featureAt = (uri: string) => {
    const document = documents.get(uri);
    if (workspace === undefined || !uri.endsWith('.feature')) return undefined;
    const file = fileURLToPath(uri);
    const project = workspace.project();
    const text = document?.getText() ?? project.textOf(file);
    return { project, file, text, steps: project.stepsOf(file, text) };
  };

  connection.onHover(({ textDocument, position }) => {
    const feature = featureAt(textDocument.uri);
    const markdown = feature === undefined ? undefined : hoverAt(feature.project, feature.file, feature.text, feature.steps, position.line, position.character, translate, shows);
    return markdown === undefined ? null : { contents: { kind: 'markdown', value: markdown } };
  });

  connection.onDefinition(({ textDocument, position }) => {
    const feature = featureAt(textDocument.uri);
    return feature === undefined ? [] : definitionsAt(feature.project, feature.steps, position.line, position.character);
  });

  connection.onCompletion(({ textDocument, position }) => {
    const feature = featureAt(textDocument.uri);
    if (feature === undefined) return newUseCaseCompletion(textDocument.uri, position.line, lineOf(textDocument.uri, position.line), position.character, translate);
    const lineText = feature.text.split('\n')[position.line] ?? '';
    return completionsAt(feature.project, feature.steps, { ...position, lineText }, translate);
  });

  connection.onReferences(({ textDocument, position }) => {
    const source = sourceAt(textDocument.uri);
    if (source === undefined) return [];
    const name = identifierAt(source.text.split('\n')[position.line] ?? '', position.character);
    const useCase = name === undefined ? [] : useCaseReferences(source.project, name);
    return useCase.length > 0 ? useCase : definitionReferences(source.project, fileURLToPath(textDocument.uri), position.line);
  });

  connection.onCodeLens(({ textDocument }) => {
    if (workspace === undefined || !textDocument.uri.startsWith('file:')) return [];
    const feature = featureAt(textDocument.uri);
    if (feature !== undefined) return featureLenses(feature.project, feature.file, feature.text, feature.steps, workspace.runs, translate, shows);
    return usageLenses(workspace.project(), fileURLToPath(textDocument.uri), workspace.runs, translate, shows);
  });

  const valueActionsAt = (uri: string, range: Range) => (featureAt(uri) === undefined ? valueActions(sourceAt(uri), uri, range, translate) : []);
  connection.onCodeAction(({ textDocument, context, range }) => [...quickFixes(textDocument.uri, context.diagnostics, (line) => lineOf(textDocument.uri, line), translate), ...verbChangeActions(context.diagnostics, (uri) => sourceAt(uri)?.text, translate), ...misplacedActorsImportActions(context.diagnostics, textDocument.uri, sourceAt(textDocument.uri)?.text, translate), ...valueActionsAt(textDocument.uri, range)]);

  connection.onPrepareRename(({ textDocument, position }) => preparedValueRename(sourceAt(textDocument.uri), textDocument.uri, position));
  connection.onRenameRequest(({ textDocument, position, newName }) => refusedAsInvalid(() => valueRenamed(sourceAt(textDocument.uri), textDocument.uri, position, newName, translate)));

  connection.languages.semanticTokens.on(({ textDocument }) => {
    const feature = featureAt(textDocument.uri);
    return { data: feature === undefined || !shows('featureFiles.actorColors') ? [] : actorTokens(feature.project, feature.steps) };
  });

  connection.languages.inlayHint.on(({ textDocument }) => {
    const feature = featureAt(textDocument.uri);
    return feature === undefined || workspace === undefined || !shows('featureFiles.caseBadge') ? [] : caseBadges(feature.project, feature.file, feature.text, workspace.runs, translate);
  });

  connection.onRequest('semanticCucumber/scenarios', ({ uri }: { uri?: string }) => {
    if (workspace === undefined) return [];
    const files = uri === undefined ? workspace.featureFiles() : [fileURLToPath(uri)];
    return files.map((file) => scenarioTree(file, documents.get(uriOf(file))?.getText() ?? workspace!.read(file), workspace!.root, translate));
  });

  connection.onRequest<ActorView | null, void>('semanticCucumber/actorView', ({ target }: { target: string }) => (workspace === undefined ? null : actorView(workspace.project(), target, translate)));

  // A view opens from a lens drawn on the text as typed: the analysis a keystroke left behind would join an older line.
  connection.onRequest<BoxView | null, void>('semanticCucumber/box', ({ target }: { target: string }) => (workspace === undefined ? null : boxView(caughtUp(workspace).project(), target, workspace.runs, translate)));

  connection.onRequest('semanticCucumber/scenarioSearch', (query: ScenarioQuery) => {
    if (workspace === undefined) return null;
    const project = workspace.project();
    return searchScenarios(indexScenarios(project, workspace.featureFiles(), workspace.runs, translate), query, translate);
  });

  connection.onRequest<SequenceView | null, void>('semanticCucumber/sequence', ({ target }: { target: string }) => (workspace === undefined ? null : sequenceView(caughtUp(workspace).project(), target, workspace.runs, translate)));

  connection.onRequest('semanticCucumber/settings', () => settingsView(translate));

  connection.onRequest('semanticCucumber/featureSummary', ({ uri }: { uri: string }) => {
    const feature = featureAt(uri);
    return feature === undefined || !shows('featureFiles.migrationStatusBar') ? null : featureSummary(feature.steps, translate);
  });

  const wizards = new WizardSessions(() => wizardLabels(translate));
  connection.onRequest('semanticCucumber/wizard/start', (start: WizardStart) =>
    refusedAsInvalid(() => {
      if (workspace === undefined) throw new WizardStartRefused('No project is open.');
      const featureOf = (uri: string) => {
        const feature = featureAt(uri);
        return feature === undefined ? undefined : { uri, text: feature.text, steps: feature.steps };
      };
      const textOf = (uri: string) => documents.get(uri)?.getText() ?? workspace!.project().textOf(fileURLToPath(uri));
      const observedOf = (uri: string, line: number) => runAtLine(workspace!.runs, workspace!.project().root, fileURLToPath(uri), textOf(uri), line)?.execution?.observed;
      return wizards.start(wizardAt(start, caughtUp(workspace).project(), { featureOf, textOf, observedOf }, translate), start.answers ?? []);
    }),
  );
  const composed = (scenario: ComposedScenario) => {
    if (workspace === undefined) throw new WizardStartRefused('No project is open.');
    const project = workspace.project();
    return { project, feature: composedFeature(documents.get(scenario.uri)?.getText() ?? project.textOf(fileURLToPath(scenario.uri)), scenario) };
  };
  connection.onRequest('semanticCucumber/composer', (scenario: ComposedScenario) =>
    refusedAsInvalid(() => {
      const { project, feature } = composed(scenario);
      const text = documents.get(scenario.uri)?.getText() ?? project.textOf(fileURLToPath(scenario.uri));
      const observed = feature.replaces && workspace !== undefined ? runAtLine(workspace.runs, project.root, fileURLToPath(scenario.uri), text, feature.start + 1)?.execution?.observed : undefined;
      return composerView(project, feature, translate, observed);
    }),
  );
  connection.onRequest('semanticCucumber/composer/write', (scenario: ComposedScenario) => refusedAsInvalid(() => composerWrite(composed(scenario).feature)));
  connection.onRequest('semanticCucumber/runOutcomes', ({ model, targets }: { model: string; targets: readonly string[] }): { target: string; outcome: ScenarioOutcome }[] => {
    if (workspace === undefined) return targets.map((target) => ({ target, outcome: { kind: 'errored', message: translate('editor.run.notPlayed') } }));
    return runOutcomes(caughtUp(workspace).project(), readModel(fileURLToPath(model)), targets, translate);
  });
  connection.onRequest('semanticCucumber/wizard/move', ({ session, move }: { session: string; move: WizardMove }) => refusedAsInvalid(() => wizards.move(session, move)));
  connection.onRequest('semanticCucumber/wizard/check', ({ session, step, value, preview }: { session: string; step: string; value: string; preview?: true }) =>
    refusedAsInvalid(() => wizards.check(session, step, value, preview)),
  );
  connection.onRequest('semanticCucumber/wizard/finish', ({ session }: { session: string }) => refusedAsInvalid(() => wizards.finish(session)));

  let publishing: ReturnType<typeof setTimeout> | undefined;
  const publishSoon = () => {
    clearTimeout(publishing);
    publishing = setTimeout(() => {
      workspace?.catchUp();
      for (const document of documents.all()) {
        const feature = featureAt(document.uri);
        if (workspace === undefined) continue;
        const diagnostics = feature === undefined ? definitionDiagnostics(sourceAt(document.uri), document.uri, translate) : featureDiagnostics(feature, workspace.runs, translate, shows);
        void connection.sendDiagnostics({ uri: document.uri, diagnostics });
      }
    }, PUBLISH_DELAY_MS);
  };
  connection.onDidChangeWatchedFiles(() => {
    workspace?.runs.invalidate();
    publishSoon();
  });
  const documentChanged = ({ document }: { document: TextDocument }) => {
    workspace?.changed(document.uri);
    publishSoon();
  };
  documents.onDidOpen(documentChanged);
  documents.onDidChangeContent(documentChanged);
  documents.onDidClose((event) => {
    void connection.sendDiagnostics({ uri: event.document.uri, diagnostics: [] });
    documentChanged(event);
  });

  documents.listen(connection);
  connection.listen();
  return connection;
}

function wizardLabels(translate: Translate<MessageKey>): WizardLabels {
  return {
    back: translate('editor.wizard.label.back'),
    cancel: translate('editor.wizard.label.cancel'),
    next: translate('editor.wizard.label.next'),
    finish: translate('editor.wizard.label.finish'),
    ready: translate('editor.wizard.label.ready'),
    filter: translate('editor.wizard.label.filter'),
    nothingMatches: translate('editor.wizard.label.nothingMatches'),
    nothingDeclared: translate('editor.wizard.label.nothingDeclared'),
    changeAnswer: translate('editor.wizard.label.changeAnswer'),
    writeLater: translate('editor.wizard.label.writeLater'),
    files: translate('editor.wizard.label.files'),
    created: translate('editor.wizard.label.created'),
    modified: translate('editor.wizard.label.modified'),
    showFile: translate('editor.wizard.label.showFile'),
    discardAnswers: translate('editor.wizard.label.discardAnswers'),
    discard: translate('editor.wizard.label.discard'),
    keepGoing: translate('editor.wizard.label.keepGoing'),
    suggested: translate('editor.wizard.label.suggested'),
  };
}

/** What a file of step definitions or of pages tells an editor: the values an assistant named, the refusals checked by the route alone, the routes the run refuses. */
function definitionDiagnostics(source: SourceAt | undefined, uri: string, translate: Translate<MessageKey>) {
  if (source === undefined) return [];
  const shown = (file: string) => uriOf(path.join(source.project.root, file)) === uri;
  const { refusalsByRoute, miswrittenPageRoutes, misplacedActs, misplacedActorsImports } = source.project.analysis;
  return [
    ...neutralValueDiagnostics(source, uri, translate),
    ...refusalByRouteDiagnostics(refusalsByRoute, shown, source.text, translate),
    ...miswrittenPageRouteDiagnostics(miswrittenPageRoutes, shown, source.text, translate),
    ...misplacedActDiagnostics(misplacedActs, shown, source.text, translate),
    ...misplacedActorsImportDiagnostics(misplacedActorsImports, shown, source.text, translate),
  ];
}

/** A steps file as the editor holds it, else as the disk does. */
function sourceOf(project: EditorProject, held: string | undefined, uri: string) {
  return { project, text: held ?? project.textOf(fileURLToPath(uri)) };
}

/** A feature's steps diagnosed, with what its last run found, each as the settings show it. */
function featureDiagnostics(feature: { project: EditorProject; file: string; text: string; steps: readonly ResolvedStep[] }, runs: RunModels, translate: Translate<MessageKey>, shows: Shows) {
  const steps = stepDiagnostics(feature.steps, translate, { front: feature.project.isFront() })
    .filter((diagnostic) => shows(SETTING_OF_DIAGNOSTIC[diagnostic.code]))
    .map((diagnostic) => ({ ...diagnostic, tags: diagnostic.tags === undefined ? undefined : [...diagnostic.tags] }));
  const lastRun = shows('featureFiles.runFindings') ? runFindings(feature.project, feature.file, feature.text, feature.steps, runs, translate).map(({ kind: _kind, ...diagnostic }) => diagnostic) : [];
  return [...steps, ...lastRun];
}

function readModel(file: string): RunModel | undefined {
  try {
    return parseRunModel(fs.readFileSync(file, 'utf8'), file);
  } catch {
    return undefined;
  }
}

function caughtUp(workspace: EditorWorkspace): EditorWorkspace {
  workspace.catchUp();
  return workspace;
}

/** What the client asked wrongly answers as such, never as a failure of the server. */
function refusedAsInvalid<R>(answer: () => R): R {
  try {
    return answer();
  } catch (error) {
    if (error instanceof UnknownWizardSession || error instanceof UnfinishedWizard || error instanceof WizardStartRefused || error instanceof ValueRenameRefused) throw new ResponseError(ErrorCodes.InvalidParams, error.message);
    throw error;
  }
}

/** The project of the editor: its documents open over the disk, analysed once per change. */
class EditorWorkspace {
  private analysed: EditorProject | undefined;
  private behind = false;

  private readonly suiteRoot: string;

  readonly runs: RunModels;

  constructor(
    readonly root: string,
    private readonly documents: TextDocuments<TextDocument>,
  ) {
    this.suiteRoot = resolveIntegrationBase(path.resolve(root, usableRunConfig(root).root ?? '.'));
    this.runs = new RunModels(reportsOf(root), diskSources, (file) => fs.statSync(file).mtimeMs);
  }

  /**
   * A keystroke in a feature changes no definition: completions and hovers keep the analysis they have, reading the
   * feature's own steps from its current text, and the publication that follows catches up. Code changes everything.
   */
  changed(uri: string): void {
    if (uri.endsWith('.feature')) this.behind = true;
    else this.analysed = undefined;
  }

  catchUp(): void {
    if (!this.behind) return;
    this.behind = false;
    this.analysed = undefined;
  }

  project(): EditorProject {
    if (this.analysed === undefined) {
      const sources = editorSources(diskSources, this.openTexts());
      this.analysed = analysedProject(this.suiteRoot, this.root, sources);
    }
    return this.analysed;
  }

  /** Every feature of the suite, those open and never saved included. */
  featureFiles(): string[] {
    return editorSources(diskSources, this.openTexts()).list(this.suiteRoot, (name) => name.endsWith('.feature'));
  }

  read(file: string): string {
    return editorSources(diskSources, this.openTexts()).read(file);
  }

  // A feature the parser refuses, half written, is read from the disk until it parses again.
  private openTexts(): Map<string, string> {
    return new Map(
      this.documents
        .all()
        .filter((document) => document.uri.startsWith('file:') && (!document.uri.endsWith('.feature') || parses(document.getText())))
        .map((document) => [fileURLToPath(document.uri), document.getText()]),
    );
  }
}

function parses(feature: string): boolean {
  try {
    new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher()).parse(feature);
    return true;
  } catch {
    return false;
  }
}

function localeOf(requested: string | undefined): Locale {
  const language = (requested ?? DEFAULT_LOCALE).slice(0, 2) as Locale;
  return SUPPORTED_LOCALES.includes(language) ? language : DEFAULT_LOCALE;
}

function translatorFor(locale: Locale): Translate<MessageKey> {
  return createTranslator(CATALOGS[locale], locale);
}
