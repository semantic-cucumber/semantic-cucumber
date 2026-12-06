/**
 * The Cucumber configuration of one case: the project's own, its features narrowed to the case's. Features given on
 * the command line add to those of the configuration instead of replacing them, and a reference family named like
 * the case would then judge it.
 */
export function passageConfigOf(projectConfig: string, features: readonly string[]): string {
  return [`import project from '${projectConfig}';`, '', `export default { ...project, paths: ${JSON.stringify(features)} };`, ''].join('\n');
}
