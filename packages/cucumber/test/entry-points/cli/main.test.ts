import fs from 'node:fs';
import { ReportsLayout } from '../../../src/configuration/project/reports-layout';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelFileName, resolveIntegrationBase, main } from '../../../src/entry-points/cli/main';
import { announceRunEnd, integrationConfig, type RunFacts } from '../../../src/entry-points/cli/run/run-configuration';
import { check } from '../../../src/model/check';
import { endRun } from '../../../src/report/generation/run-end';
import { loadRunConfig } from '../../../src/configuration/project/run-config';
import { renderProjectHome } from '../../../src/report/pages/project/project-home-page';
import { projectWithCucumber } from './codemod/cucumber-installation';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';
import { writeRunFile } from '../../../src/model/facts/run/run-file';
import { readReportModelFile, writeFrozenModel } from '../../../src/model/facts/run/frozen-model';
import { withServedScriptsInlined } from '../../report/shell/served/served-scripts-inlined';
import { readCheckedCommandLine } from '../../../src/entry-points/cli/command-line/command-line';
import { RUN_SPECIFICATION, RunOptions } from '../../../src/entry-points/cli/run/run-options';

let root: string;

function browser() {
  const opened: string[] = [];
  const served: ((route: string) => string)[] = [];
  return {
    opened,
    served,
    open: (target: string) => opened.push(target),
    serve: (render: (route: string) => string, onReady: (url: string) => void) => {
      served.push(render);
      onReady('http://localhost:4242/');
    },
  };
}

/** The route of an address the command announced, as the server receives it. */
function pathOf(url: string | undefined): string {
  return new URL(url ?? 'http://localhost/').pathname;
}

/** The project's address the command announced: outside a terminal, it opens nothing. */
function announced(io: { lines: string[] }): string | undefined {
  return io.lines.join('\n').match(/http:\/\/localhost:\d+\/projects\/\S+/)?.[0];
}

function console() {
  const out: string[] = [];
  const err: string[] = [];
  return { out: (l: string) => out.push(l), err: (l: string) => err.push(l), lines: out, errors: err };
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-cli-'));
  fs.writeFileSync(path.join(root, 'steps.ts'), "import { Given } from '@cucumber/cucumber';\n");
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('main', () => {
  // `--root` comes first here: an option, not a command, and the dispatch must still fall back on `report`.
  it("behaves as 'report' when no command is given", async () => {
    fs.writeFileSync(
      path.join(root, 'a.feature'),
      'Feature: f\n  Scenario: s\n    Given a step\n',
    );
    const chrome = browser();
    const io = console();

    expect(await main(['--root', root], io, chrome)).toBe(0);

    expect(io.lines.join('\n')).toContain('http://localhost:4242/projects/');
    expect(chrome.served[0]!(pathOf(announced(io)))).toContain('Read the analysis report');
  });

  it('shows the help and succeeds on --help', () => {
    const io = console();

    expect(main(['--help'], io)).toBe(0);
  });

  it('shows the help instead of running a command asked for its help', async () => {
    const io = console();

    expect(await main(['history', 'backfill', '--help'], io)).toBe(0);
    expect(await main(['run', '-h'], io)).toBe(0);

    expect(io.lines.join('\n')).toContain('history backfill');
    expect(io.errors).toEqual([]);
  });

  // 074: one stack at a time can be kept, every stack plays on the same ports.
  it('refuses to keep the environment of every stack', async () => {
    const io = console();

    expect(await main(['run', '--reuse-env', '--stack', 'all'], io)).toBe(1);
    expect(io.errors.join('\n')).toContain('--reuse-env keeps the environment of one stack');
  });

  it('knows env down, among the everyday commands of the help', () => {
    const io = console();

    main(['env', '--help'], io);

    expect(io.lines.join('\n')).toContain('semantic-cucumber env down');
    expect(io.lines.join('\n')).toContain('--reuse-env');
  });

  it('refuses, before starting anything, an option the command does not read, and names the commands that read it', () => {
    const io = console();

    expect(main(['run', '--dry-run'], io)).toBe(1);
    expect(io.errors.join('\n')).toBe(
      ['--dry-run is not an option of run.', '  It works with: init, generate, migrate-expressions, attach, detach.', 'semantic-cucumber run --help shows the description and options of run.'].join('\n'),
    );
  });

  it('refuses an option that takes a value when none follows it, before starting anything', () => {
    const io = console();

    expect(main(['run', '--tags'], io)).toBe(1);
    expect(io.errors.join('\n')).toBe(['--tags needs a value.', 'semantic-cucumber run --help shows the description and options of run.'].join('\n'));
  });

  it('refuses --fresh without --reuse-env', () => {
    const io = console();

    expect(main(['run', '--fresh'], io)).toBe(1);
    expect(io.errors.join('\n')).toBe(['--fresh only works with --reuse-env.', 'semantic-cucumber run --help shows the description and options of run.'].join('\n'));
  });

  it('refuses report --from-run without --out: the served page shows the run of reference, not a trace named', () => {
    const io = console();

    expect(main(['report', '--from-run', 'other/semantic-exec.json'], io)).toBe(1);
    expect(io.errors.join('\n')).toBe(['--from-run only works with --out.', 'semantic-cucumber report --help shows the description and options of report.'].join('\n'));
  });

  // Three lines, not the whole help under one line of error.
  it('refuses an unknown command in three lines, with the closest command', () => {
    const io = console();

    expect(main(['chek'], io)).toBe(1);
    expect(io.errors.join('\n')).toBe(['Unknown command: chek', 'Did you mean check?', 'semantic-cucumber --help lists the commands.'].join('\n'));
  });

  // The hint names the command that was run, not check for every one.
  it('suggests the command that was run when nothing is analysed', () => {
    const io = console();

    expect(main(['report', '--root', root, '--features', 'nulle-part', '--out', path.join(root, 'x.html')], io)).toBe(1);
    expect(io.errors.join('\n')).toContain('semantic-cucumber report --features <folder> --steps <folder>');
  });

  it('lists the modified files', () => {
    const io = console();

    expect(main(['attach', '--root', root], io)).toBe(0);
    expect(io.lines.join('\n')).toContain('steps.ts  (1 import)');
    expect(fs.readFileSync(path.join(root, 'steps.ts'), 'utf8')).toContain(
      '@semantic-cucumber/cucumber',
    );
  });

  it('writes nothing with --dry-run', () => {
    const io = console();
    const before = fs.readFileSync(path.join(root, 'steps.ts'), 'utf8');

    main(['attach', '--root', root, '--dry-run'], io);

    expect(io.lines.join('\n')).toContain('would be modified');
    expect(fs.readFileSync(path.join(root, 'steps.ts'), 'utf8')).toBe(before);
  });

  it('says so when there is nothing to do', () => {
    const io = console();
    main(['attach', '--root', root], io);

    const second = console();
    main(['attach', '--root', root], second);

    expect(second.lines.join('\n')).toContain('Nothing to do');
  });

  // "0 files · no inconsistency" read as a success although no analysis had taken place.
  it('fails rather than announcing a success when nothing is analysed', () => {
    const io = console();

    expect(main(['check', '--root', root, '--features', 'nulle-part'], io)).toBe(1);
    expect(io.errors.join('\n')).toContain('No .feature file found');
    expect(io.lines.join('\n')).not.toContain('Aucune incohérence');
  });

  // A folder it cannot read is said as a path, not as a Node stack.
  it.skipIf(process.getuid?.() === 0)('says a folder is unreadable, without a Node stack', () => {
    const io = console();
    const locked = path.join(root, 'locked');
    fs.mkdirSync(path.join(locked, 'features'), { recursive: true });
    fs.writeFileSync(path.join(locked, 'features', 'a.feature'), 'Feature: a\n  Scenario: s\n    Given a step\n');
    fs.mkdirSync(path.join(locked, 'steps'));
    fs.chmodSync(path.join(locked, 'steps'), 0o000);
    try {
      expect(main(['check', '--root', locked], io)).toBe(1);
      expect(io.errors.join('\n')).toMatch(/^✖ Cannot read .*steps: permission denied\.$/);
    } finally {
      fs.chmodSync(path.join(locked, 'steps'), 0o755);
    }
  });

  it('analyses without being given the folders', () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'features', 'order.feature'),
      'Feature: S\n\n  Scenario: A\n    Given an order exists\n',
    );
    fs.writeFileSync(
      path.join(root, 'steps.ts'),
      "import { Given } from '@cucumber/cucumber';\nGiven('an order exists', () => {});\n",
    );
    const io = console();

    expect(main(['check', '--root', root], io)).toBe(0);
    expect(io.lines.join('\n')).toContain('Checked 1 .feature file: 1 step, 1 definition.');
  });

  it('fails on an HTTP action that declares no access, naming its file and line', () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(path.join(root, 'features', 'order.feature'), 'Feature: S\n\n  Scenario: A\n    Given an order exists\n');
    fs.writeFileSync(
      path.join(root, 'steps.ts'),
      "import { UseCases, Given } from '@semantic-cucumber/cucumber';\nGiven.Fact('an order exists').applyIn(orderDb, () => {});\nexport const readOrder = UseCases.create({ description: 'Read an order', http: { route: { method: 'GET', path: '/orders/:id' }, exec: () => 1 } });\n",
    );
    const io = console();

    expect(main(['check', '--root', root], io)).toBe(1);
    expect(io.lines.join('\n')).toContain('steps.ts:3   Read an order');
  });

  it('fails on an action nothing triggers, naming its file and line', () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(path.join(root, 'features', 'order.feature'), 'Feature: S\n\n  Scenario: A\n    Given an order exists\n');
    fs.writeFileSync(
      path.join(root, 'steps.ts'),
      "import { UseCases, Given } from '@semantic-cucumber/cucumber';\nGiven.Fact('an order exists').applyIn(orderDb, () => {});\nexport const ping = UseCases.create({ description: 'Ping' });\n",
    );
    const io = console();

    expect(main(['check', '--root', root], io)).toBe(1);
    expect(io.lines.join('\n')).toContain('steps.ts:3   Ping');
  });

  it('fails on an event declared twice, naming both places', () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(path.join(root, 'features', 'order.feature'), 'Feature: S\n\n  Scenario: A\n    Given an order exists\n');
    fs.writeFileSync(
      path.join(root, 'steps.ts'),
      "import { Events, Given } from '@semantic-cucumber/cucumber';\nGiven.Fact('an order exists').applyIn(orderDb, () => {});\nexport const one = Events.message({ topic: 'orders', event: 'OrderCreated' });\nexport const two = Events.message({ topic: 'orders', event: 'OrderCreated' });\n",
    );
    const io = console();

    expect(main(['check', '--root', root], io)).toBe(1);
    expect(io.lines.join('\n')).toContain('orders · OrderCreated   steps.ts:3, steps.ts:4');
  });

  describe('a role, a reason, a scope or a way the analysis cannot read', () => {
    function project(steps: string): void {
      fs.mkdirSync(path.join(root, 'features'), { recursive: true });
      fs.writeFileSync(path.join(root, 'features', 'staff.feature'), 'Feature: S\n\n  Scenario: A\n    Given the member is a merchandiser\n');
      fs.writeFileSync(path.join(root, 'steps.ts'), steps);
    }

    it('fails on a value a function computes, strict or not, naming its file and line', () => {
      project("import { Given } from '@semantic-cucumber/cucumber';\nGiven.ActorHasRoles('the {actor} is a merchandiser', [rolesOf('merchandiser')], cb);\n");
      const io = console();

      expect(main(['check', '--root', root], io)).toBe(1);
      expect(io.lines.join('\n')).toContain("steps.ts:2");
      expect(io.lines.join('\n')).toContain("rolesOf('merchandiser')");
    });

    it('warns of a value it cannot follow, and fails on it only when strict', () => {
      project("import { Given } from '@semantic-cucumber/cucumber';\nlet role = 'merchandiser';\nGiven.ActorHasRoles('the {actor} is a merchandiser', [role], cb);\n");

      const lenient = console();
      expect(main(['check', '--root', root], lenient)).toBe(0);
      expect(lenient.lines.join('\n')).toContain('steps.ts:3');

      expect(main(['check', '--root', root, '--strict'], console())).toBe(1);
    });
  });

  // The partial run `test:integration:semantic` writes under reports/semantic/, read by --reports.
  it('reads the last run from the folder --reports names, a partial run included', () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(path.join(root, 'features', 'order.feature'), 'Feature: S\n\n  Scenario: A\n    Given an order exists\n');
    fs.writeFileSync(path.join(root, 'steps.ts'), "import { Given } from '@semantic-cucumber/cucumber';\nGiven.Fact('an order exists').applyIn(orderDb, () => {});\n");
    const partial = path.join(root, 'reports', 'semantic');
    fs.mkdirSync(partial, { recursive: true });
    writeRunFile(path.join(partial, 'semantic-exec.json'), [
      { feature: 'features/order.feature', scenario: 'A', line: 3, status: 'passed', durationMs: 1, uncalledStubs: ['customers:readCustomer'] } as never,
    ]);
    const io = console();

    main(['check', '--root', root, '--reports', partial], io);

    const printed = io.lines.join('\n');
    expect(printed).toContain('From the last run (');
    expect(printed).toContain('customers:readCustomer');
  });

  describe('report', () => {
    const corpus = () => {
      fs.mkdirSync(path.join(root, 'features'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'features', 'order.feature'),
        'Feature: S\n\n  Scenario: A\n    Given an order exists\n',
      );
      fs.writeFileSync(
        path.join(root, 'steps.ts'),
        "import { Given } from '@cucumber/cucumber';\nGiven('an order exists', () => {});\n",
      );
    };

    it('serves the project home on the single server, gives its address, and writes nothing', async () => {
      corpus();
      const chrome = browser();
      const io = console();

      expect(await main(['report', '--root', root], io, chrome)).toBe(0);

      expect(announced(io)).toBe(`http://localhost:4242/projects/${encodeURIComponent(path.basename(root))}/home`);
      // Outside a terminal, nothing opens by itself.
      expect(chrome.opened).toEqual([]);
      const projectHome = chrome.served[0]!(pathOf(announced(io)));
      expect(projectHome).toContain('Read the analysis report');
      expect(projectHome).toContain('No run has been made on this test suite yet.');
      expect(chrome.served[0]!('/')).toContain('My projects');
      expect(fs.existsSync(path.join(root, 'semantic-cucumber-report.html'))).toBe(false);
    });

    // The execution route falls back on the home rather than on an empty page.
    it('offers the analysis and a first run as long as no run exists', async () => {
      corpus();
      const chrome = browser();
      const io = console();
      await main(['report', '--root', root], io, chrome);
      const render = chrome.served[0]!;
      const base = pathOf(announced(io)).replace(/home$/, '');

      expect(render(`${base}home`)).toContain('Start a run');
      expect(render(`${base}execution`)).toContain('Read the analysis report');
    });

    it('serves the analysis under the project address, regenerated on every load', async () => {
      corpus();
      const chrome = browser();
      const io = console();
      await main(['report', '--root', root], io, chrome);
      const render = chrome.served[0]!;
      const analysisRoute = pathOf(announced(io)).replace(/home$/, 'analyse');

      expect(render(analysisRoute)).toContain('<!doctype html>');

      fs.writeFileSync(
        path.join(root, 'features', 'autre.feature'),
        'Feature: B\n\n  Scenario: Ajouté après le démarrage\n    Given an order exists\n',
      );

      expect(render(analysisRoute)).toContain('Ajouté après le démarrage');
    });

    it('opens the analysis directly with --analyse, skipping the home', async () => {
      corpus();
      const chrome = browser();
      const io = console();
      await main(['report', '--root', root, '--analyse'], io, chrome);

      expect(announced(io)).toMatch(/\/analyse$/);
      expect(chrome.served[0]!(pathOf(announced(io)))).toContain('<!doctype html>');
      expect(chrome.served[0]!(pathOf(announced(io)))).not.toContain('id="execTile"');
    });

    it('writes a static page where asked, without serving', () => {
      corpus();
      const chrome = browser();

      expect(main(['report', '--root', root, '--out', path.join(root, 'analyse.html')], console(), chrome)).toBe(0);
      expect(fs.existsSync(path.join(root, 'analyse.html'))).toBe(true);
      expect(chrome.served).toEqual([]);
    });

    // Resolved under --root, a relative --out crashed on a raw ENOENT when the folder was missing.
    it('resolves --out from the current folder and creates its folder', () => {
      corpus();
      const destination = path.join(root, 'pages', 'neuves', 'analyse.html');

      expect(main(['report', '--root', root, '--out', path.relative(process.cwd(), destination)], console(), browser())).toBe(0);
      expect(fs.existsSync(destination)).toBe(true);
    });

    // The page announced "without a run" embedded the trace left in reports/.
    it('writes the analysis alone with --analyse --out, even when a run exists', () => {
      corpus();
      const withRun = path.join(root, 'with-run.html');
      const analysisOnly = path.join(root, 'analysis-only.html');
      const reports = path.join(root, 'reports');
      fs.mkdirSync(reports, { recursive: true });
      fs.writeFileSync(path.join(reports, 'semantic-exec.json'), JSON.stringify({ version: 2, runs: [] }));

      main(['report', '--root', root, '--reports', reports, '--out', withRun], console(), browser());
      main(['report', '--root', root, '--reports', reports, '--analyse', '--out', analysisOnly], console(), browser());

      expect(fs.readFileSync(analysisOnly, 'utf8')).not.toBe(fs.readFileSync(withRun, 'utf8'));
    });

    it('opens the written static page with --open', () => {
      corpus();
      const chrome = browser();

      main(['report', '--root', root, '--out', path.join(root, 'analyse.html'), '--open'], console(), chrome);

      expect(chrome.opened).toEqual([pathToFileURL(path.join(root, 'analyse.html')).href]);
    });

    // Nothing analysed is not "nothing to report": an empty page would be a false green light.
    it('refuses to write a page when nothing was analysed', () => {
      const io = console();

      expect(main(['report', '--root', root, '--features', 'nulle-part'], io)).toBe(1);
      expect(io.errors.join('\n')).toContain('No .feature file found');
      expect(fs.existsSync(path.join(root, 'semantic-cucumber-report.html'))).toBe(false);
    });
  });

  it('restores the imports with detach', () => {
    projectWithCucumber(root);
    main(['attach', '--root', root], console());
    main(['detach', '--root', root], console());

    expect(fs.readFileSync(path.join(root, 'steps.ts'), 'utf8')).toBe(
      "import { Given } from '@cucumber/cucumber';\n",
    );
  });

  // 059: detach only undoes attach; it once returned 0 on a migrated suite and left it broken.
  describe('detach on what attach did not write', () => {
    const migratedSteps = "import { When } from '@semantic-cucumber/cucumber';\n\nWhen.ActorPerforms('(the ){customer} orders', cb);\n";
    const migratedInit = "import { initSemantics } from '@semantic-cucumber/cucumber';\nimport { back } from '@semantic-cucumber/system';\n";
    const manifest = '{ "devDependencies": { "@cucumber/cucumber": "*", "@semantic-cucumber/cucumber": "*" } }\n';

    beforeEach(() => {
      projectWithCucumber(root, { 'steps.ts': migratedSteps, 'semantics/init.ts': migratedInit, 'package.json': manifest });
    });

    it.each([[[]], [['--dry-run']]])('refuses with every construction, its file and line, and writes nothing (%j)', (flags) => {
      const io = console();

      expect(main(['detach', '--root', root, ...flags], io)).toBe(1);

      expect(io.errors.join('\n')).toBe(
        [
          'detach only undoes attach: 3 constructions have no plain Cucumber form.',
          '  semantics/init.ts:1  initSemantics — not exported by @cucumber/cucumber',
          '  semantics/init.ts:2  @semantic-cucumber/system — another package of the library',
          '  steps.ts:3  When.ActorPerforms — a semantic operation',
          'No files were modified. Converting a migrated suite back to plain Cucumber is not what detach does.',
        ].join('\n'),
      );
      expect(fs.readFileSync(path.join(root, 'steps.ts'), 'utf8')).toBe(migratedSteps);
      expect(fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8')).toBe(migratedInit);
      expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(manifest);
    });

    it('refuses a project without Cucumber installed, since nothing says what it exports', () => {
      fs.rmSync(path.join(root, 'node_modules'), { recursive: true });
      const io = console();

      expect(main(['detach', '--root', root], io)).toBe(1);
      expect(io.errors.join('\n')).toContain('@cucumber/cucumber is not installed here');
      expect(fs.readFileSync(path.join(root, 'steps.ts'), 'utf8')).toBe(migratedSteps);
    });
  });
});

describe('modelFileName', () => {
  it('keeps the name of a plain project', () => {
    expect(modelFileName('orders')).toBe('orders.model.json');
  });

  it('flattens the name of a scoped package into a single file, without a subfolder', () => {
    expect(modelFileName('@semantic-cucumber/front-suite')).toBe('semantic-cucumber-front-suite.model.json');
  });
});

describe('integrationConfig', () => {
  const at = (base: string, rel: string) => path.join(base, rel);
  const facts = (extra: Partial<RunFacts> = {}): RunFacts => ({ base: 'base', reports: ReportsLayout.of('reports'), hasDrivers: false, ...extra });

  // drivers.ts first: it plugs the drivers before any system is declared.
  it('derives the .feature files and the order drivers → semantics → steps, loaded by ts-node', () => {
    const config = integrationConfig(facts({ base: 'test/integration', hasDrivers: true, loading: 'require' }));

    expect(config.paths).toEqual([at('test/integration', 'features/**/*.feature')]);
    expect(config.requireModule).toEqual(['ts-node/register']);
    expect(config.require).toEqual([
      at('test/integration', 'semantics/drivers.ts'),
      at('test/integration', 'semantics/**/!(*.test).ts'),
      at('test/integration', 'steps/**/*.ts'),
    ]);
  });

  it('tells the formatter a run narrowed to part of the suite, and only such a run', () => {
    expect(integrationConfig(facts({ partial: true })).formatOptions).toMatchObject({ partial: true });
    expect(integrationConfig(facts()).formatOptions).not.toHaveProperty('partial');
  });

  // Given a source, the formatter takes it for declared: a front would show the routes of a file it does not serve.
  it('hands the formatter a route inventory only when the project declares one', () => {
    const end = { keepsSuiteModel: false, history: undefined, played: {} };

    expect(integrationConfig(facts({ end })).formatOptions).not.toHaveProperty('routes');
    expect(integrationConfig(facts({ end: { ...end, routes: '/project/openapi.json' } })).formatOptions).toMatchObject({ routes: '/project/openapi.json' });
  });

  it('omits drivers.ts when it does not exist', () => {
    expect(integrationConfig(facts()).require).toEqual([at('base', 'semantics/**/!(*.test).ts'), at('base', 'steps/**/*.ts')]);
  });

  it('loads the steps as ES modules, without ts-node, for a project that lacks it', () => {
    const config = integrationConfig(facts({ loading: 'import' }));
    expect(config.import).toEqual([at('base', 'semantics/**/!(*.test).ts'), at('base', 'steps/**/*.ts')]);
    expect(config).not.toHaveProperty('requireModule');
    expect(config).not.toHaveProperty('require');
  });

  it('keeps the project Cucumber configuration and only adds the execution report', () => {
    const config = integrationConfig(facts({ ownConfiguration: true }));
    expect(config).not.toHaveProperty('paths');
    expect(config).not.toHaveProperty('require');
    expect(config).not.toHaveProperty('import');
    // The project may already have its formatter on stdout: Cucumber refuses two.
    expect(config.format).toEqual([['@semantic-cucumber/cucumber/execution-report', at('reports', '.execution-report.stream')]]);
  });

  it('writes the report to reports/semantic-report.html without serving it, persisting the run trace', () => {
    const config = integrationConfig(facts());

    // Cucumber's summary, without the library's hooks and frames in a failure.
    expect(config.format).toContain('@semantic-cucumber/cucumber/run-summary');
    expect(config.formatOptions).toMatchObject({ announce: false });
    expect(config.format).not.toContain('progress');
    expect(config.formatOptions).toMatchObject({
      root: 'base',
      run: at('reports', 'semantic-exec.json'),
      out: at('reports', 'semantic-report.html'),
      serve: false,
    });
    // In a terminal, the live scenario lines of the run button are noise.
    expect(config.formatOptions).not.toHaveProperty('liveScenarios');
  });

  it('hands the formatter what run alone knows of the end of the run: its stack, its options, its inventory', () => {
    const end = { keepsSuiteModel: false, history: { label: 'orders', tags: '@orders' }, played: { features: 'features', steps: '.' }, routes: 'src/routes.ts', routesExclude: '/health' };

    expect(integrationConfig(facts({ end })).formatOptions).toMatchObject({
      history: { stack: 'orders', tags: '@orders' },
      features: 'features',
      steps: '.',
      routes: 'src/routes.ts',
      routesExclude: '/health',
    });
    expect(integrationConfig(facts({ end })).formatOptions).not.toHaveProperty('model');
  });

  it('tells the formatter a partial run joins no history, and keeps the suite\'s model where it lives', () => {
    const end = { keepsSuiteModel: true, history: undefined, played: {}, routes: 'src/routes.ts' };

    expect(integrationConfig(facts({ end })).formatOptions).toMatchObject({ history: false, model: false });
  });

  it('streams each scenario for the console of the page that started the run', () => {
    expect(integrationConfig(facts({ liveScenarios: true })).formatOptions).toMatchObject({ serve: false, liveScenarios: true });
  });

  it('leaves the opening of the page to the run itself: the formatter opens nothing', () => {
    expect(integrationConfig(facts()).formatOptions).not.toHaveProperty('open');
  });

  it('passes the trace option when a sequence path is given', () => {
    expect(integrationConfig(facts({ sequenceTrace: 'reports/sequence.ndjson' })).formatOptions).toMatchObject({ trace: 'reports/sequence.ndjson' });
  });

  it('adds no trace option without a sequence path, for a corpus that is not instrumented', () => {
    expect(integrationConfig(facts()).formatOptions).not.toHaveProperty('trace');
  });
});

describe('renderProjectHome', () => {
  // A single view to read: the execution report contains the recomputed analysis and the run.
  it('leads to the execution report when a run exists, not to the analysis alone', () => {
    const page = renderProjectHome({ hasRun: true, project: 'orders', locale: 'fr' });

    expect(page).toContain("Voir le rapport d'exécution");
    expect(page).toContain('href="/execution"');
    expect(page).not.toContain('href="/analyse"');
  });

  it('leads to the analysis and says no run took place, without a run', () => {
    const page = renderProjectHome({ hasRun: false, project: 'orders', locale: 'fr' });

    expect(page).toContain('href="/analyse"');
    expect(page).not.toContain('id="execTile"');
    expect(page).toContain("Aucun run n'a encore été effectué sur ce jeu de tests.");
  });

  it('offers to start a first or a new run, and the console, when canRun', () => {
    expect(renderProjectHome({ hasRun: false, project: 'x', canRun: true, locale: 'fr' })).toContain('Lancer un run');
    const withRun = renderProjectHome({ hasRun: true, project: 'x', canRun: true, locale: 'fr' });
    expect(withRun).toContain('Lancer un nouveau run');
    expect(withRun).toContain('id="runConsole"');
    expect(withRun).toContain('/run-stream');
  });

  it('speaks English by default, console statuses included', () => {
    const page = renderProjectHome({ hasRun: true, project: 'x', canRun: true });
    expect(page).toContain('<html lang="en">');
    expect(page).toContain('See the execution report');
    expect(withServedScriptsInlined(page)).toContain('"splash.running":"Running…"');
  });

  it('has no run tile in a frozen page (canRun false)', () => {
    expect(renderProjectHome({ hasRun: true, project: 'x' })).not.toContain('id="runTile"');
  });
})

describe('run — ready-made configuration', () => {
  it('reads semantic-cucumber.json, or returns {} when it is missing', () => {
    expect(loadRunConfig(root)).toEqual({});

    fs.writeFileSync(
      path.join(root, 'semantic-cucumber.json'),
      JSON.stringify({ root: 'test/integration', env: { up: 'echo up', health: 'http://x/health' } }),
    );

    expect(loadRunConfig(root)).toEqual({
      root: 'test/integration',
      env: { up: 'echo up', health: 'http://x/health' },
    });
  });

  // The test/integration fallback makes `run` callable from the project root.
  it('guesses the base: the candidate if it holds features/, otherwise test/integration', () => {
    fs.mkdirSync(path.join(root, 'a', 'features'), { recursive: true });
    expect(resolveIntegrationBase(path.join(root, 'a'))).toBe(path.join(root, 'a'));

    fs.mkdirSync(path.join(root, 'b', 'test', 'integration', 'features'), { recursive: true });
    expect(resolveIntegrationBase(path.join(root, 'b'))).toBe(path.join(root, 'b', 'test', 'integration'));

    expect(resolveIntegrationBase(path.join(root, 'c'))).toBe(path.join(root, 'c'));
  });

  // A glob matching nothing used to serve an empty report silently.
  it('fails loudly, before loading Cucumber or setting up the environment, when no .feature is found', async () => {
    const io = console();

    expect(await main(['run', '--root', root], io)).toBe(1);
    expect(io.errors.join('\n')).toContain('No .feature file');
  });
})

describe('the end of a run — the frozen model, then what run says of it', () => {
  const options = () => new RunOptions(readCheckedCommandLine(['--root', root, '--reports', 'reports'], RUN_SPECIFICATION));
  // The project name comes from the cwd package.json (the semantic-cucumber repo under test), else the corpus basename.
  const reportsDir = () => path.join(root, 'reports');
  const modelPath = () => path.join(reportsDir(), 'semantic-cucumber.model.json');

  const corpusWithApi = () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'features', 'x.feature'),
      'Feature: F\n\n  Scenario: A\n    Given an order exists\n',
    );
    fs.writeFileSync(
      path.join(root, 'steps.ts'),
      "import { Given } from '@cucumber/cucumber';\n" +
        "const readMe = Operation.query({ description: 'Read identity', match: { method: 'GET', path: '/me' } });\n" +
        "export const customerApi = Systems.ExternalAPI.create({ backend: 'customers', name: 'directory', operations: { me: readMe } });\n" +
        "Given('an order exists', () => {});\n",
    );
  };
  const writeTrace = () => {
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, 'reports', 'semantic-exec.json'), JSON.stringify({ version: 2, runs: [] }));
  };

  it('freezes <project>.model.json, with the discovered apis and their backend', () => {
    corpusWithApi();
    writeTrace();

    endRun({ cwd: process.cwd(), root, project: 'semantic-cucumber', runFile: path.join(root, 'reports', 'semantic-exec.json'), analysis: check({ root }), runs: [], history: { kind: 'decided', stack: undefined } });

    expect(fs.existsSync(modelPath())).toBe(true);
    const model = readReportModelFile(modelPath());
    expect(model.apis).toEqual([
      expect.objectContaining({ system: 'customers:directory', backend: 'customers', view: 'directory' }),
    ]);
  });

  it('says nothing as long as no trace exists, so it never describes a run that did not happen', () => {
    corpusWithApi();
    const io = console();

    announceRunEnd({ base: root, reports: ReportsLayout.of(path.join(root, 'reports')), analysis: check({ root }), keepsSuiteModel: false }, options(), io, createTranslator(CATALOGS.en, 'en'));

    expect([...io.lines, ...io.errors]).toEqual([]);
  });

  it('says so when Cucumber played scenarios the analysis found no feature of, rather than leaving out the model in silence', () => {
    writeTrace();
    const io = console();

    announceRunEnd({ base: root, reports: ReportsLayout.of(path.join(root, 'reports')), analysis: check({ root }), keepsSuiteModel: false }, options(), io, createTranslator(CATALOGS.en, 'en'));

    expect(fs.existsSync(modelPath())).toBe(false);
    expect(io.errors.join('\n')).toContain(`Cucumber played the scenarios, but the analysis found no .feature under ${root}: no model, no coverage.`);
  });

  it('sums the run up from the analysis it is given, without analysing the suite again', () => {
    corpusWithApi();
    writeTrace();
    const io = console();
    const nothingAnalysed = check({ root: path.join(root, 'nowhere') });

    announceRunEnd({ base: root, reports: ReportsLayout.of(path.join(root, 'reports')), analysis: nothingAnalysed, keepsSuiteModel: false }, options(), io, createTranslator(CATALOGS.en, 'en'));

    expect(io.errors.join('\n')).toContain('the analysis found no .feature');
  });
})

describe('the registry of projects, from the command line', () => {
  const registryIn = (env: NodeJS.ProcessEnv = {}) => ({ file: path.join(root, 'state', 'projects.json'), env });
  const suite = () => {
    fs.mkdirSync(path.join(root, 'features'), { recursive: true });
    fs.writeFileSync(path.join(root, 'features', 'a.feature'), 'Feature: f\n  Scenario: s\n    Given a step\n');
  };

  it('registers the project a command played in', () => {
    suite();
    const projects = registryIn();

    expect(main(['report', '--root', root, '--out', path.join(root, 'page.html')], console(), browser(), projects)).toBe(0);

    expect(new ProjectRegistry(projects.file).list().map((project) => project.path)).toEqual([root]);
    expect(new ProjectRegistry(projects.file).list()[0]?.launch).toMatchObject({ path: root, root, node: process.execPath });
  });

  it('registers no project played in a temporary folder, and says so', () => {
    suite();
    const projects = { ...registryIn(), temporaryRoots: [path.dirname(root)] };
    const io = console();

    expect(main(['report', '--root', root, '--out', path.join(root, 'page.html')], io, browser(), projects)).toBe(0);

    expect(fs.existsSync(projects.file)).toBe(false);
    expect(io.errors.join('\n')).toContain(`Not added to your projects: ${root} is in a temporary folder.`);
  });

  it('leaves alone a registry a later version of the library wrote, and says so', () => {
    suite();
    const projects = registryIn();
    fs.mkdirSync(path.dirname(projects.file), { recursive: true });
    fs.writeFileSync(projects.file, JSON.stringify({ format: 2, projects: [] }));
    const io = console();

    expect(main(['report', '--root', root, '--out', path.join(root, 'page.html')], io, browser(), projects)).toBe(0);

    expect(fs.readFileSync(projects.file, 'utf8')).toBe(JSON.stringify({ format: 2, projects: [] }));
    expect(io.errors.join('\n')).toContain('Not added to your projects: a more recent version of semantic-cucumber wrote the registry of this machine. Update semantic-cucumber in this project.');
  });

  it('registers nothing for a dry run, nor once the registry is turned off', () => {
    suite();
    const projects = registryIn();
    main(['migrate-dom', '--root', root, '--dry-run'], console(), browser(), projects);
    main(['report', '--root', root, '--out', path.join(root, 'page.html')], console(), browser(), registryIn({ SEMANTIC_CUCUMBER_NO_REGISTRY: '1' }));

    expect(fs.existsSync(projects.file)).toBe(false);
  });

  it('lists the projects when the bare command is played outside any project', () => {
    const io = console();

    expect(main([], io, browser(), registryIn())).toBe(0);

    expect(io.lines.join('\n')).toContain('No project yet');
  });
});

describe('report and model — the run they read, in the reports folder the project configures', () => {
  const projectWritingTo = (folder: string) => {
    fs.writeFileSync(path.join(root, 'semantic-cucumber.json'), JSON.stringify({ reports: folder }));
    fs.writeFileSync(path.join(root, 'a.feature'), 'Feature: f\n  Scenario: s\n    Given a step\n');
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    writeRunFile(path.join(root, folder, 'semantic-exec.json'), [{ feature: 'a.feature', scenario: 's', line: 2, status: 'passed', durationMs: 7 }]);
    vi.spyOn(process, 'cwd').mockReturnValue(root);
  };
  afterEach(() => vi.restoreAllMocks());

  it('model reads the run where the project writes its reports', async () => {
    projectWritingTo('out');
    const model = path.join(root, 'service.model.json');

    expect(await main(['model', '--root', root, '--out', model], console(), browser())).toBe(0);

    expect(JSON.parse(fs.readFileSync(model, 'utf8'))).toMatchObject({ run: { runs: [{ scenario: 's', status: 'passed' }] } });
  });

  it('report announces the run its served page shows: the last complete one, and the partial one played since', async () => {
    fs.writeFileSync(path.join(root, 'a.feature'), 'Feature: f\n  Scenario: s\n    Given a step\n  Scenario: t\n    Given a step\n');
    const reports = path.join(root, 'reports');
    fs.mkdirSync(reports);
    const complete = [
      { feature: 'a.feature', scenario: 's', line: 2, status: 'passed' as const, durationMs: 7 },
      { feature: 'a.feature', scenario: 't', line: 4, status: 'failed' as const, durationMs: 7 },
    ];
    writeFrozenModel(reports, path.basename(root), check({ root }), complete);
    writeRunFile(path.join(reports, 'semantic-exec.json'), [complete[0]!]);
    const evening = new Date('2026-10-24T19:28:00Z');
    fs.utimesSync(path.join(reports, modelFileName(path.basename(root))), evening, evening);
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    const io = console();
    const chrome = browser();

    await main(['report', '--root', root], io, chrome);

    const line = io.lines.find((said) => said.includes('.feature file')) ?? '';
    expect(line).toMatch(/with the last complete run, of .+ \(1 of 2 scenarios green\) · a more recent partial run, 1 scenario of 2, of .+\n/);
    const home = chrome.served[0]!(pathOf(announced(io)));
    expect(home).toContain('1 of 2 scenarios green');
    expect(home).toContain('A more recent partial run: 1 scenario of 2');
  });

  it('report shows the run where the project writes its reports', async () => {
    projectWritingTo('out');
    const page = path.join(root, 'page.html');

    await main(['report', '--root', root, '--out', page], console(), browser());

    expect(fs.readFileSync(page, 'utf8')).toContain('"durationMs":7');
  });
});

describe('model — a service written for link and report', () => {
  it('writes the facts of its run, which link reads as its model', async () => {
    fs.writeFileSync(path.join(root, 'a.feature'), 'Feature: f\n  Scenario: s\n    Given a step\n');
    const runFile = path.join(root, 'semantic-exec.json');
    writeRunFile(runFile, [{ feature: 'a.feature', scenario: 's', line: 2, status: 'passed', durationMs: 7 }]);
    const out = path.join(root, 'service.model.json');
    const io = console();

    expect(await main(['model', '--root', root, '--from-run', runFile, '--out', out], io, browser())).toBe(0);

    const written = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(written).toMatchObject({ format: 2, run: { runs: [{ scenario: 's', status: 'passed' }] } });
    expect(written.analysis).not.toHaveProperty('editor');
    expect(readReportModelFile(out).execution?.summary).toMatchObject({ passed: 1, total: 1 });
    expect(await main(['link', out, out], console(), browser())).toBe(0);
  });
});
