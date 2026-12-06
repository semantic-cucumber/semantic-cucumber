import { onlyForm, type CliCommand, type CommandHelp } from '../dispatch/cli-command';
import { ANALYSED_PROJECT, SERVED_PORT } from '../help/shared-options';
import { runLinkCommand, runModelCommand } from './model-commands';
import { runReportCommand } from './report-command';
import {
  LINK_SPECIFICATION,
  LinkOptions,
  MODEL_SPECIFICATION,
  ModelOptions,
  REPORT_SPECIFICATION,
  ReportOptions,
  SERVE_SPECIFICATION,
  ServeOptions,
} from './report-options';
import { runServeCommand } from './serve-command';

const REPORT_HELP: CommandHelp = {
  group: 'read',
  summary: 'cli.help.report.summary',
  usage: 'cli.help.report.usage',
  description: 'cli.help.report.description',
  sections: [
    {
      title: 'cli.help.section.report',
      options: [
        { synopsis: '--analyse', role: 'cli.help.report.analyse' },
        { synopsis: '--execution', role: 'cli.help.report.execution' },
        { synopsis: '--out <file>', role: 'cli.help.report.out' },
        { synopsis: '--from-run <f>', role: 'cli.help.report.fromRun' },
        { synopsis: '--open', role: 'cli.help.report.open' },
        SERVED_PORT,
      ],
    },
    { title: 'cli.help.section.project', options: ANALYSED_PROJECT },
  ],
};

export const REPORT_COMMAND: CliCommand<ReportOptions> = {
  name: 'report',
  forms: onlyForm('report', REPORT_SPECIFICATION),
  help: REPORT_HELP,
  parse: (line) => new ReportOptions(line),
  execute: runReportCommand,
};

export const SERVE_COMMAND: CliCommand<ServeOptions> = {
  name: 'serve',
  forms: onlyForm('serve', SERVE_SPECIFICATION),
  parse: (line) => new ServeOptions(line),
  execute: runServeCommand,
};

export const MODEL_COMMAND: CliCommand<ModelOptions> = {
  name: 'model',
  forms: onlyForm('model', MODEL_SPECIFICATION),
  parse: (line) => new ModelOptions(line),
  execute: runModelCommand,
};

export const LINK_COMMAND: CliCommand<LinkOptions> = {
  name: 'link',
  forms: onlyForm('link', LINK_SPECIFICATION),
  parse: (line) => new LinkOptions(line),
  execute: runLinkCommand,
};
