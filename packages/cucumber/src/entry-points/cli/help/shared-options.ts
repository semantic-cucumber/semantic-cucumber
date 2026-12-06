import type { HelpOption } from '../dispatch/cli-command';

export const ROOT_OF_TESTS: HelpOption = { synopsis: '--root <dir>', role: 'cli.help.option.rootOfTests' };
export const ROOT_OF_PROJECT: HelpOption = { synopsis: '--root <dir>', role: 'cli.help.option.rootOfProject' };
export const FEATURES: HelpOption = { synopsis: '--features <dir>', role: 'cli.help.option.features' };
export const STEPS: HelpOption = { synopsis: '--steps <dir>', role: 'cli.help.option.steps' };
export const REPORTS_READ: HelpOption = { synopsis: '--reports <dir>', role: 'cli.help.option.reportsRead' };
export const HTTP_ROUTES: HelpOption = { synopsis: '--http-routes <f>', role: 'cli.help.option.httpRoutes' };
export const HTTP_EXCLUDE: HelpOption = { synopsis: '--http-exclude <p>', role: 'cli.help.option.httpExclude' };
export const DRY_RUN: HelpOption = { synopsis: '--dry-run', role: 'cli.help.option.dryRun' };
export const OPEN: HelpOption = { synopsis: '--open', role: 'cli.help.option.open' };
export const SERVED_PORT: HelpOption = { synopsis: '--port <n>', role: 'cli.help.option.servedPort' };
export const SERVER_PORT: HelpOption = { synopsis: '--port <n>', role: 'cli.help.option.serverPort' };

/** Where a command that reads the project's scenarios finds them, and the routes its HTTP coverage counts. */
export const ANALYSED_PROJECT: readonly HelpOption[] = [ROOT_OF_TESTS, FEATURES, STEPS, REPORTS_READ, HTTP_ROUTES, HTTP_EXCLUDE];
