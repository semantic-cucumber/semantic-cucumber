// eslint-disable-next-line @typescript-eslint/no-explicit-any
type EmitWarning = (...args: any[]) => void;

const CUCUMBER_GLOB = /^glob is an experimental feature/;

/** `process.emitWarning` without the one Node prints when Cucumber 13 lists its paths with `fs.glob` (Node 22). */
export function withoutCucumberGlobWarning(emit: EmitWarning): EmitWarning {
  return (...args) => {
    const [warning, type] = args;
    const message = warning instanceof Error ? warning.message : String(warning);
    const name = warning instanceof Error ? warning.name : type;
    if (name === 'ExperimentalWarning' && CUCUMBER_GLOB.test(message)) return;
    emit(...args);
  };
}
