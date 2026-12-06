import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { diagnoseRunFailure, type FailureEvidence } from '../../../../../src/entry-points/cli/run/failure/run-diagnosis';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');

const evidence = (text: string, more: Partial<FailureEvidence> = {}): FailureEvidence => ({ step: 'start', text, nodeFrom: 'terminal', ...more });

// Each extract is a real log, as the run that showed the case wrote it.
const ANGULAR_NODE = `"npm run start:wiremock" stopped before the environment responded.
Node.js version v22.14.0 detected.
The Angular CLI requires a minimum Node.js version of v22.22.3 or v24.15.0 or v26.0.0.
Please update your Node.js version or visit https://nodejs.org/ for additional instructions.`;

const NODE_PORT = `Error: listen EADDRINUSE: address already in use :::47811
    at Server.setupListenHandle [as _listen2] (node:net:1908:16)
  code: 'EADDRINUSE',
  errno: -48,
  syscall: 'listen',
  address: '::',
  port: 47811
}
Node.js v22.14.0`;

const DOCKER_PORT =
  'docker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint blissful_mendel (9d80314072541ceb): Bind for 0.0.0.0:47813 failed: port is already allocated';

describe('the likely cause of a run that stopped before its scenarios', () => {
  it('names the Node the run uses and the one the project asks for, from Angular’s words', () => {
    const diagnosis = diagnoseRunFailure(evidence(ANGULAR_NODE), en);

    expect(diagnosis?.cause).toBe('The run uses Node v22.14.0; the project asks for v22.22.3 or v24.15.0 or v26.0.0.');
    expect(diagnosis?.command).toBe('nvm use');
  });

  it('sends a run started from the page back to the server, whose Node it took', () => {
    const diagnosis = diagnoseRunFailure(evidence(ANGULAR_NODE, { nodeFrom: 'server' }), en);

    expect(diagnosis?.action).toContain('restart the server from a terminal at the right version');
    expect(diagnosis?.command).toBe('nvm use && npx semantic-cucumber server stop');
  });

  it('reads npm’s engine check, with the Node found on the PATH when the log does not say it', () => {
    const log = 'npm error code EBADENGINE\nnpm error engine Not compatible with your version of node/npm: shop@1.0.0\nnpm error notsup Required: {"node":">=24"}';

    expect(diagnoseRunFailure(evidence(log, { node: 'v22.14.0' }), en)?.cause).toBe('The run uses Node v22.14.0; the project asks for >=24.');
  });

  it('names the process that holds a port Node could not listen on, and how to stop it', () => {
    const diagnosis = diagnoseRunFailure(evidence(NODE_PORT, { portHolder: (port) => (port === 47811 ? { pid: 4242, command: 'node' } : undefined) }), en);

    expect(diagnosis?.cause).toBe('Port 47811 is already taken by node (pid 4242).');
    expect(diagnosis?.command).toBe('kill 4242');
  });

  it('finds the port in Node’s error object when the tail cut the message above it', () => {
    const tail = NODE_PORT.split('\n').slice(2).join('\n');

    expect(diagnoseRunFailure(evidence(tail), en)?.cause).toBe('Port 47811 is already taken.');
  });

  it('reads Angular’s own words for a port in use', () => {
    expect(diagnoseRunFailure(evidence("Port 4201 is already in use.\nUse '--port' to specify a different port."), en)?.cause).toBe('Port 4201 is already taken.');
  });

  it('tells a container holding a port from a process, and lists it', () => {
    const diagnosis = diagnoseRunFailure(evidence(DOCKER_PORT, { step: 'up' }), en);

    expect(diagnosis?.cause).toBe('A container already holds port 47813.');
    expect(diagnosis?.command).toBe('docker ps --filter publish=47813');
  });

  it('says Docker is not running', () => {
    const log = 'Cannot connect to the Docker daemon at unix:///Users/me/.docker/run/docker.sock. Is the docker daemon running?';

    expect(diagnoseRunFailure(evidence(log, { step: 'up' }), en)?.cause).toBe('Docker is not running.');
  });

  it('keeps the named registry as the login target when the image is private', () => {
    const log =
      'Error response from daemon: failed to resolve reference "ghcr.io/acme/shop:1": failed to authorize: failed to fetch anonymous token: unexpected status from GET request to https://ghcr.io/token?scope=repository%3Aacme%2Fshop%3Apull&service=ghcr.io: 403 Forbidden';

    expect(diagnoseRunFailure(evidence(log, { step: 'up' }), en)?.command).toBe('docker login ghcr.io');
  });

  it('offers checking the image reference before logging in when Docker cannot distinguish a missing image from a private one', () => {
    const log = "Error response from daemon: pull access denied for acme/shop, repository does not exist or may require 'docker login'";

    const diagnosis = diagnoseRunFailure(evidence(log, { step: 'up' }), en);

    expect(diagnosis).toEqual({
      cause: 'The image may not exist or may be private: Docker reports the same error in both cases.',
      action: 'first check the image name and tag in the command or Docker configuration. If the image is private, check your access rights and log in to its registry with the command below.',
      command: 'docker login',
    });
    expect(diagnoseRunFailure(evidence(log, { step: 'up' }), fr)).toEqual({
      cause: "L'image peut ne pas exister ou être privée : Docker donne la même erreur dans les deux cas.",
      action: "vérifier d'abord le nom et le tag de l'image dans la commande ou la configuration Docker. Si l'image est privée, vérifier vos droits d'accès et vous connecter à son registre avec la commande ci-dessous.",
      command: 'docker login',
    });
  });

  it('says dependencies are missing on a module not found', () => {
    expect(diagnoseRunFailure(evidence("Error: Cannot find module 'left-pad'\nRequire stack:"), en)).toMatchObject({ cause: 'Dependencies are missing.', command: 'npm ci' });
  });

  // A shell cannot tell a tool of the project from one of the system: `ng` comes with npm ci, `nc` does not.
  it('names the command a shell did not find, as each shell says it, without sending to npm ci alone', () => {
    const said = { action: 'if it comes from a dependency of the project, run npm ci. Otherwise, install this tool on the machine.' };

    expect(diagnoseRunFailure(evidence('sh: ng: command not found'), en)).toEqual({ cause: 'The command ng was not found.', ...said });
    expect(diagnoseRunFailure(evidence('sh: 1: nc: not found'), en)).toEqual({ cause: 'The command nc was not found.', ...said });
    expect(diagnoseRunFailure(evidence('/bin/bash: line 3: wait-for-it: command not found'), en)).toEqual({ cause: 'The command wait-for-it was not found.', ...said });
    expect(diagnoseRunFailure(evidence('zsh: command not found: ng'), en)).toEqual({ cause: 'The command ng was not found.', ...said });
  });

  it('does not take a line of the application that says something was not found for a missing dependency', () => {
    expect(diagnoseRunFailure(evidence('[orders] WARN customer 42: not found, answering 404'), en)).toBeUndefined();
  });

  it('says dependencies are missing on a package not found by an ES module', () => {
    const log = "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'kafkajs' imported from /app/src/event-publisher.ts";

    expect(diagnoseRunFailure(evidence(log), en)?.command).toBe('npm ci');
  });

  it('names the missing file and the import to fix when a path, not a package, is not found, without npm ci', () => {
    const log =
      "Cannot find module '/repo/examples/shared/src/tokens.ts' imported from /repo/examples/suite/semantics/actors/customer.actor.ts";

    expect(diagnoseRunFailure(evidence(log), en)).toEqual({
      cause: 'A file the code imports does not exist: /repo/examples/shared/src/tokens.ts.',
      action: 'check the path written in the import of /repo/examples/suite/semantics/actors/customer.actor.ts, or whether the file moved: npm ci would not bring it back.',
    });
    expect(diagnoseRunFailure(evidence(log), fr)?.cause).toBe("Un fichier importé par le code n'existe pas : /repo/examples/shared/src/tokens.ts.");
  });

  it('names a missing relative file required by CommonJS, which says no importer on its line', () => {
    const log = "Error: Cannot find module '../shared/tokens'\nRequire stack:\n- /repo/test/steps/order.steps.ts";

    expect(diagnoseRunFailure(evidence(log), en)).toEqual({
      cause: 'A file the code imports does not exist: ../shared/tokens.',
      action: 'check the path written in the import, or whether the file moved: npm ci would not bring it back.',
    });
  });

  it('asks to rebuild a native module compiled for another Node', () => {
    const log = "Error: The module '/app/node_modules/bcrypt/lib/binding/bcrypt_lib.node' was compiled against a different Node.js version using NODE_MODULE_VERSION 115. This version of Node.js requires NODE_MODULE_VERSION 127.";

    expect(diagnoseRunFailure(evidence(log), en)?.command).toBe('npm rebuild');
  });

  it('says the application ran out of memory', () => {
    const log = 'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n----- Native stack trace -----';

    expect(diagnoseRunFailure(evidence(log), en)?.cause).toBe('The application ran out of memory.');
  });

  it('puts a compile error on the application, at the file and line the compiler named', () => {
    const tsc = "src/bad.ts(1,7): error TS2322: Type 'string' is not assignable to type 'number'.";
    const pretty = "src/app/bad.ts:12:5 - error TS2322: Type 'string' is not assignable to type 'number'.";

    expect(diagnoseRunFailure(evidence(tsc), en)).toEqual({ cause: 'The application does not compile — not the library.', action: 'fix the error at src/bad.ts:1.' });
    expect(diagnoseRunFailure(evidence(pretty), en)?.action).toBe('fix the error at src/app/bad.ts:12.');
  });

  it('puts a compile error met while Cucumber loads the tests on the test files, not on the application', () => {
    const steps = "TSError: ⨯ Unable to compile TypeScript:\ntest/integration/steps/orders.steps.ts(12,5): error TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.";

    expect(diagnoseRunFailure(evidence(steps, { step: 'cucumber' }), en)).toEqual({ cause: 'The test files do not compile.', action: 'fix the error at test/integration/steps/orders.steps.ts:12.' });
  });

  it('says nothing answered on the health URL when the application kept running without a word', () => {
    const diagnosis = diagnoseRunFailure(evidence('Environment still unhealthy after 180s: http://localhost:4201/', { step: 'health', health: { url: 'http://localhost:4201/', seconds: 180 } }), en);

    expect(diagnosis?.cause).toBe('Nothing answered on http://localhost:4201/ in 180 s.');
  });

  it('tells a health that answered badly from one that never answered: another process may hold the address', () => {
    // Real: a server on :: answered 500 to localhost while Angular listened on 127.0.0.1 only.
    const reason = 'Environment still unhealthy after 180s: http://localhost:4300/ (last answer: 500)';
    const diagnosis = diagnoseRunFailure(evidence(reason, { step: 'health', health: { url: 'http://localhost:4300/', seconds: 180 } }), en);

    expect(diagnosis?.cause).toBe('http://localhost:4300/ answered 500, never a success, in 180 s.');
  });

  it('prefers what the log says over a health that never answered', () => {
    const log = "Environment still unhealthy after 180s: http://localhost:4201/\nsrc/app/bad.ts:12:5 - error TS2322: Type 'string' is not assignable.";

    expect(diagnoseRunFailure(evidence(log, { step: 'health', health: { url: 'http://localhost:4201/', seconds: 180 } }), en)?.cause).toContain('does not compile');
  });

  it('does not guess at a case it does not know', () => {
    expect(diagnoseRunFailure(evidence('"npm start" stopped before the environment responded.\nSomething odd happened.'), en)).toBeUndefined();
  });

  it('speaks the reader’s language', () => {
    expect(diagnoseRunFailure(evidence(ANGULAR_NODE), fr)?.cause).toBe('Le run tourne sous Node v22.14.0 ; le projet demande v22.22.3 or v24.15.0 or v26.0.0.');
  });
});
