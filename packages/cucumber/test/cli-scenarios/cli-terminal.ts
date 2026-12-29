import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TuiTest, type Cell } from '@microsoft/tui-test';
import { ENTRY_POINT, isolatedEnvironment } from './semantic-cucumber';
import type { ScratchProject } from './scratch-project';

const EXIT_CODE_REPORTER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'exit-code-reporter.mjs');
const EXIT_CODE_LINE = /exit code: (\d+)/;
const ANSWER_TIMEOUT_MS = 15_000;
const COMMAND_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 50;

export const TICKED = '◉';
const ERASE_LINE = '\x7f'.repeat(80);

function withoutMark(line: string): string {
  return line.replace(/[◯◉]/g, '').trim();
}

function definedVariables(environment: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(environment).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

export class CliTerminal {
  private constructor(private readonly terminal: TuiTest) {}

  static start(project: ScratchProject, ...args: string[]): Promise<CliTerminal> {
    return CliTerminal.startWith(isolatedEnvironment(project), project, args);
  }

  /** As a user's terminal shows it: the isolated environment turns colours off, so that screens compare as text. */
  static startInColour(project: ScratchProject, ...args: string[]): Promise<CliTerminal> {
    const { NO_COLOR: _plain, ...coloured } = isolatedEnvironment(project);
    return CliTerminal.startWith(coloured, project, args);
  }

  private static async startWith(environment: NodeJS.ProcessEnv, project: ScratchProject, args: readonly string[]): Promise<CliTerminal> {
    const terminal = TuiTest.ephemeral('semantic-cucumber');
    await terminal.run(process.execPath, [EXIT_CODE_REPORTER, ENTRY_POINT, ...args], {
      cwd: project.root,
      env: definedVariables(environment),
      cols: 160,
      rows: 70,
    });
    return new CliTerminal(terminal);
  }

  async waitFor(text: string): Promise<void> {
    await this.terminal.getByText(text).expect({ timeout: ANSWER_TIMEOUT_MS });
  }

  async answer(question: string, text: string): Promise<void> {
    await this.waitForQuestion(question);
    await this.submit(text);
  }

  async answerEach(question: string, text: string, until: string): Promise<void> {
    for (let asked = await this.waitForQuestion(question, until); !asked.includes(until); asked = await this.waitForQuestion(question, until)) {
      await this.submit(text);
    }
  }

  async choose(question: string, choice: string): Promise<void> {
    await this.waitForQuestion(question);
    const visited = new Set<string>();
    for (let line = await this.highlightedLine(); !line.includes(choice); line = await this.highlightedLine()) {
      if (visited.has(line)) throw new Error(`No choice "${choice}" under "${question}":\n${await this.screen()}`);
      visited.add(line);
      await this.press('Down');
    }
    await this.confirmChoice();
  }

  /** Through the columns of a route: each label opened in turn, the last one chosen. */
  async browse(question: string, ...labels: string[]): Promise<void> {
    await this.waitForQuestion(question);
    for (const [index, label] of labels.entries()) {
      const visited = new Set<string>();
      for (let cell = await this.focusedCell(); !cell.includes(label); cell = await this.focusedCell()) {
        if (visited.has(cell)) throw new Error(`No "${label}" under "${question}":\n${await this.screen()}`);
        visited.add(cell);
        await this.press('Down');
      }
      if (index < labels.length - 1) await this.press('Right');
      else await this.confirmChoice();
    }
  }

  async type(question: string, text: string): Promise<void> {
    await this.waitForQuestion(question);
    const before = await this.terminal.text();
    await this.terminal.write(text);
    await this.until(async () => (await this.terminal.text()) !== before);
  }

  async retype(question: string, text: string): Promise<void> {
    await this.waitForQuestion(question);
    await this.terminal.write(ERASE_LINE);
    await this.submit(text);
  }

  // A list of choices loops back to its first one: going on past it would toggle again what was set.
  async tickExactly(question: string, choices: readonly string[]): Promise<void> {
    await this.waitForQuestion(question);
    const visited = new Set<string>();
    for (let line = await this.highlightedLine(); !visited.has(withoutMark(line)); line = await this.highlightedLine()) {
      visited.add(withoutMark(line));
      const wanted = choices.some((choice) => line.includes(choice));
      if (wanted !== line.includes(TICKED)) await this.press('Space');
      await this.press('Down');
    }
    await this.confirmChoice();
  }

  async pressKey(key: string): Promise<void> {
    await this.press(key);
  }

  async interrupt(question: string): Promise<void> {
    await this.waitForQuestion(question);
    await this.terminal.write('\x03');
  }

  async accept(question: string): Promise<void> {
    await this.waitForQuestion(question);
    await this.confirmChoice();
  }

  async lineOf(text: string): Promise<string> {
    await this.waitFor(text);
    return (await this.terminal.text()).split('\n').find((line) => line.includes(text)) ?? '';
  }

  /** The colour of the first character of the line that shows this text. */
  async colourOf(text: string): Promise<Cell['fg']> {
    await this.waitFor(text);
    const lines = (await this.terminal.text()).split('\n');
    const row = lines.findIndex((line) => line.includes(text));
    const column = (lines[row] ?? '').search(/\S/);
    const [cell] = await this.terminal.cells(column, row, 1, 1);
    return cell?.fg ?? 'default';
  }

    async exitCode(): Promise<number> {
    await this.terminal.getByText('exit code:').expect({ timeout: COMMAND_TIMEOUT_MS });
    const code = EXIT_CODE_LINE.exec(await this.terminal.text())?.[1];
    return Number(code);
  }

  screen(): Promise<string> {
    return this.terminal.text();
  }

  async close(): Promise<void> {
    await this.terminal.closeQuiet();
  }

  // A question answered stays on the screen, marked ✔: only the one asked now is marked ?.
  private async waitForQuestion(...questions: string[]): Promise<string> {
    let asked: string | undefined;
    await this.until(async () => {
      asked = (await this.terminal.text())
        .split('\n')
        .find((line) => line.trimStart().startsWith('?') && questions.some((question) => line.includes(question)));
      return asked !== undefined;
    }, `the question "${questions.join('" or "')}"`);
    return asked ?? '';
  }

  private async submit(text: string): Promise<void> {
    const answered = await this.answeredCount();
    await this.terminal.submit(text);
    await this.until(async () => (await this.answeredCount()) > answered);
  }

  private async confirmChoice(): Promise<void> {
    const answered = await this.answeredCount();
    await this.terminal.press('Enter');
    await this.until(async () => (await this.answeredCount()) > answered);
  }

  private async press(key: string): Promise<void> {
    const before = await this.terminal.text();
    await this.terminal.press(key);
    await this.until(async () => (await this.terminal.text()) !== before);
  }

  private async answeredCount(): Promise<number> {
    return (await this.terminal.text()).split('\n').filter((line) => line.trimStart().startsWith('✔')).length;
  }

  private async until(condition: () => Promise<boolean>, awaited = 'the terminal to move'): Promise<void> {
    const deadline = Date.now() + ANSWER_TIMEOUT_MS;
    while (!(await condition())) {
      if (Date.now() > deadline) throw new Error(`Waited in vain for ${awaited}:\n${await this.screen()}`);
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  }

  // Columns side by side: the cell the arrows move in runs from its mark to the next column.
  private async focusedCell(): Promise<string> {
    const line = (await this.terminal.text()).split('\n').find((candidate) => candidate.includes('❯')) ?? '';
    const cell = line.slice(line.indexOf('❯'));
    return cell.split('│')[0]?.trim() ?? '';
  }

  private async highlightedLine(): Promise<string> {
    return ((await this.terminal.text()).split('\n').find((candidate) => candidate.trimStart().startsWith('❯')) ?? '').trim();
  }
}
