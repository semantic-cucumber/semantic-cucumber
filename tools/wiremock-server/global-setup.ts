import { execFileSync } from 'node:child_process';

const IMAGE = 'wiremock/wiremock:3.13.2';

/** Gives the tests of a real WireMock a server of their own, which they would otherwise skip in silence without. */
export default async function startWiremock(): Promise<(() => void) | undefined> {
  if (process.env['WIREMOCK_URL'] !== undefined) return undefined;
  const container = docker('run', '-d', '--rm', '-p', '127.0.0.1::8080', IMAGE);
  const stop = () => void docker('stop', container);
  try {
    const url = `http://${docker('port', container, '8080/tcp').split('\n')[0]}`;
    await untilItAnswers(url);
    process.env['WIREMOCK_URL'] = url;
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}

function docker(...args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

async function untilItAnswers(url: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const answered = await fetch(`${url}/__admin/mappings`).then((response) => response.ok, () => false);
    if (answered) return;
    await new Promise((elapsed) => setTimeout(elapsed, 500));
  }
  throw new Error(`The WireMock started from ${IMAGE} did not answer on ${url} within a minute.`);
}
