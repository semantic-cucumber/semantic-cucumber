import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * A service of demo-shop run instrumented by @semantic-cucumber/otel, so its report carries sequence diagrams.
 * The otel package is not published, so the service's image cannot install it: the service runs on the host, its
 * dependencies in their containers. Its environment is the one compose gives it, each address of a container
 * rewritten to the port it publishes on the host.
 */

/** What `docker compose config --format json` says of the services this needs. */
export interface ComposeConfig {
  readonly services: Readonly<Record<string, ComposeService>>;
}

interface ComposeService {
  readonly environment?: Readonly<Record<string, string | null>>;
  readonly ports?: readonly { readonly target: number; readonly published?: string }[];
  readonly depends_on?: Readonly<Record<string, { readonly condition?: string }>>;
}

/** The host port a container is reached on: the one published for that port, else its only published one. */
export function hostPortOf(config: ComposeConfig, service: string, port: number): string | undefined {
  const ports = config.services[service]?.ports ?? [];
  const published = ports.filter((mapping) => mapping.published !== undefined);
  const exact = published.find((mapping) => mapping.target === port);
  if (exact !== undefined) return exact.published;
  // Kafka is reached in the network on one listener and from the host on another, published alone.
  return published.length === 1 ? published[0]!.published : undefined;
}

/** The service's environment for the host: `mysql:3306` becomes `localhost:3307`, wherever it appears in a value. */
export function hostEnvironment(config: ComposeConfig, service: string): Record<string, string> {
  const environment = config.services[service]?.environment ?? {};
  return Object.fromEntries(
    Object.entries(environment).map(([name, value]) => [
      name,
      (value ?? '').replace(/\b([a-z][a-z0-9-]*):(\d+)\b/g, (address, host: string, port: string) => {
        const published = hostPortOf(config, host, Number(port));
        return published === undefined ? address : `localhost:${published}`;
      }),
    ]),
  );
}

/** The containers the service needs, split between those that keep running and those that run once (a topic creation). */
export function dependenciesOf(config: ComposeConfig, service: string): { readonly running: string[]; readonly once: string[] } {
  const declared = Object.entries(config.services[service]?.depends_on ?? {}).filter(([name]) => config.services[name] !== undefined);
  return {
    running: declared.filter(([, dependency]) => dependency.condition !== 'service_completed_successfully').map(([name]) => name),
    once: declared.filter(([, dependency]) => dependency.condition === 'service_completed_successfully').map(([name]) => name),
  };
}

/** The port the service listens on, as compose publishes it. */
export function servicePort(config: ComposeConfig, service: string): string {
  const port = config.services[service]?.ports?.[0]?.published;
  if (port === undefined) throw new Error(`The service ${service} publishes no port in the compose file.`);
  return port;
}

/** The run configuration of a service, its environment replaced by the instrumented one; the rest, stacks included, kept. */
export interface TracedRun {
  readonly tool: string;
  readonly composeFile: string;
  readonly service: string;
  readonly serviceFolder: string;
  readonly traceFile: string;
  readonly port: string;
}

export function tracedConfiguration(original: Readonly<Record<string, unknown>>, traced: TracedRun): Record<string, unknown> {
  const env = (original['env'] ?? {}) as Readonly<Record<string, unknown>>;
  const tool = `npx tsx ${traced.tool}`;
  return {
    ...original,
    env: {
      ...env,
      up: `${tool} up ${traced.composeFile} ${traced.service}`,
      start: `${tool} start ${traced.composeFile} ${traced.service} ${traced.serviceFolder} ${traced.traceFile}`,
      health: `http://localhost:${traced.port}/health`,
    },
    sequenceTrace: traced.traceFile,
  };
}

/** The compose file the service's `up` names: `docker compose -f ../docker-compose.yml up …`. */
export function composeFileOf(up: string | undefined): string {
  const named = /-f\s+(\S+)/.exec(up ?? '');
  if (named === null) throw new Error(`The env.up of the service names no compose file (-f): ${up ?? 'none'}.`);
  return named[1]!;
}

/** The port the service publishes, read from compose; a container needs no running engine to say it. */
export function publishedPortOf(composeFile: string, service: string): string {
  return servicePort(composeConfig(composeFile), service);
}

function composeConfig(composeFile: string): ComposeConfig {
  const read = spawnSync('docker', ['compose', '-f', composeFile, 'config', '--format', 'json'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (read.status !== 0) throw new Error(`docker compose config failed: ${read.stderr}`);
  return JSON.parse(read.stdout) as ComposeConfig;
}

function compose(composeFile: string, ...args: string[]): void {
  const done = spawnSync('docker', ['compose', '-f', composeFile, ...args], { stdio: 'inherit' });
  if (done.status !== 0) throw new Error(`docker compose ${args.join(' ')} failed.`);
}

/** Raises what the service needs, without the service: the profiles of the stack come from the environment, as for `up`. */
function raiseDependencies(composeFile: string, service: string): void {
  const config = composeConfig(composeFile);
  const { running, once } = dependenciesOf(config, service);
  compose(composeFile, 'up', '-d', '--build', '--wait', ...running);
  for (const name of once) compose(composeFile, 'run', '--rm', name);
}

/** Starts the service on the host, instrumented; it runs until the run stops it. */
function startInstrumented(composeFile: string, service: string, serviceFolder: string, traceFile: string): void {
  const config = composeConfig(composeFile);
  // The flag lets a Node 22 older than 22.18 run the service's TypeScript, as its image does.
  const started = spawn('node', ['--experimental-strip-types', '--import', '@semantic-cucumber/otel/register', 'src/main.ts'], {
    cwd: serviceFolder,
    stdio: 'inherit',
    env: { ...process.env, ...hostEnvironment(config, service), SEMANTIC_CUCUMBER_TRACE_FILE: traceFile },
  });
  const stop = () => started.kill();
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  started.on('exit', (code) => process.exit(code ?? 0));
}

// `tsx traced-service.ts up <compose> <service>` and `… start <compose> <service> <folder> <trace>`, as `run` calls them.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, composeFile, service, serviceFolder, traceFile] = process.argv.slice(2);
  if (command === 'up' && composeFile !== undefined && service !== undefined) raiseDependencies(composeFile, service);
  else if (command === 'start' && composeFile !== undefined && service !== undefined && serviceFolder !== undefined && traceFile !== undefined) {
    startInstrumented(composeFile, service, serviceFolder, traceFile);
  } else {
    throw new Error('Usage: traced-service.ts up <compose> <service> | start <compose> <service> <folder> <trace>');
  }
}
