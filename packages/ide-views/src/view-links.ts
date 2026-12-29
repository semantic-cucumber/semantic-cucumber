import type { Command, ViewText } from '@semantic-cucumber/cucumber/lsp-protocol';

import { escapeHtml } from './escape-html';

interface DrawnLinks {
  readonly firstIndex: number;
  readonly commands: readonly Command[];
}

export class ViewLinks {
  private readonly commands: Command[] = [];
  private readonly firstIndex: number;

  constructor(private readonly earlier: DrawnLinks = { firstIndex: 0, commands: [] }) {
    this.firstIndex = earlier.firstIndex + earlier.commands.length;
  }

  // A link clicked as its view is replaced still belongs to the view before: no index is given twice.
  redrawn(): ViewLinks {
    return new ViewLinks({ firstIndex: this.firstIndex, commands: this.commands });
  }

  link(html: string, command: Command | undefined): string {
    return command === undefined ? html : `<a href="#" data-command="${this.register(command)}">${html}</a>`;
  }

  register(command: Command): number {
    return this.firstIndex + this.commands.push(command) - 1;
  }

  text(text: ViewText): string {
    return this.link(escapeHtml(text.text), text.link);
  }

  commandAt(index: number): Command | undefined {
    return this.commands[index - this.firstIndex] ?? this.earlier.commands[index - this.earlier.firstIndex];
  }
}
