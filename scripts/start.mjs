// Starts the three local servers of Mesa 42 and stops them together.
//
//   node scripts/start.mjs dev                   rsbuild dev
//   node scripts/start.mjs demo [--skip-build]   build, then rsbuild preview
//
// Local only: Zephyr is off (ZE_DISABLED=true), so nothing is published.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MODES = {
  dev: { command: 'dev', title: 'development mode' },
  demo: { command: 'preview', title: 'demo builds' },
};

// Remotes first: when port 3000 answers, the whole demo is ready.
const REMOTES = [
  {
    name: 'orders',
    dir: 'apps/orders',
    port: 3001,
    ready: ['http://localhost:3001/mf-manifest.json'],
  },
  {
    name: 'products',
    dir: 'apps/products',
    port: 3002,
    ready: ['http://localhost:3002/mf-manifest.json'],
  },
];
const SHELL = { name: 'shell', dir: 'apps/shell', port: 3000, ready: ['http://localhost:3000/'] };
const APPS = [...REMOTES, SHELL];

const READY_TIMEOUT_MS = 90_000;
const STOP_TIMEOUT_MS = 3_000;
const INTERRUPT_GRACE_MS = 250;

const localEnv = { ...process.env, ZE_DISABLED: 'true' };

const modeName = process.argv[2];
const mode = MODES[modeName];
const skipBuild = process.argv.includes('--skip-build');

if (!mode) {
  console.error('Usage: node scripts/start.mjs <dev|demo> [--skip-build]');
  process.exit(1);
}

const servers = [];
let stopping = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isPortInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: 'localhost' });
    const finish = (inUse) => {
      socket.destroy();
      resolve(inUse);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

function runBuild() {
  return new Promise((resolve, reject) => {
    const child = spawn('pnpm', ['run', 'build'], {
      cwd: root,
      env: localEnv,
      stdio: 'inherit',
      // On Windows pnpm is a .cmd file and needs a shell.
      shell: process.platform === 'win32',
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`The build ended with code ${code}.`));
    });
  });
}

function startServer(app) {
  const appDir = path.join(root, app.dir);
  // Rsbuild runs directly in Node, with nothing in between, so the shutdown reaches the server.
  const requireFromApp = createRequire(path.join(appDir, 'package.json'));
  const rsbuildCli = path.join(
    path.dirname(requireFromApp.resolve('@rsbuild/core/package.json')),
    'bin',
    'rsbuild.js',
  );

  const child = spawn(process.execPath, [rsbuildCli, mode.command], {
    cwd: appDir,
    env: localEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { app, child, output: [] };
  servers.push(server);

  for (const stream of [child.stdout, child.stderr]) {
    readline.createInterface({ input: stream }).on('line', (line) => {
      // Demo mode keeps the server output and shows it only if something goes wrong.
      if (modeName === 'dev') console.log(`[${app.name}] ${line}`);
      else server.output.push(line);
    });
  }

  child.once('exit', (code, signal) => {
    // Ctrl+C reaches this process and the servers at the same time: wait a moment before
    // treating the exit of a server as a failure.
    setTimeout(() => {
      if (stopping) return;
      console.error(`\nThe ${app.name} server stopped (${signal ?? `code ${code}`}).`);
      if (server.output.length > 0) console.error(server.output.join('\n'));
      void shutdown(1);
    }, INTERRUPT_GRACE_MS);
  });

  return server;
}

async function waitUntilReady(server) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (const url of server.app.ready) {
    for (;;) {
      if (stopping) return;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
        if (response.ok) break;
      } catch {
        // The server is not answering yet.
      }
      if (Date.now() > deadline) {
        throw new Error(`${server.app.name} did not answer at ${url}.`);
      }
      await sleep(150);
    }
  }
}

function stopServer({ child }) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    const force = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
    child.once('exit', () => {
      clearTimeout(force);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function shutdown(exitCode) {
  if (stopping) return;
  stopping = true;
  await Promise.all(servers.map(stopServer));
  process.exit(exitCode);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    if (!stopping) console.log('\nStopping the servers…');
    void shutdown(0);
  });
}

async function main() {
  for (const app of APPS) {
    if (await isPortInUse(app.port)) {
      throw new Error(
        `Port ${app.port} (${app.name}) is already in use. Stop the process that holds it and try again.`,
      );
    }
  }

  if (modeName === 'demo' && !skipBuild) {
    console.log('Building Orders, Products and the shell, without publishing…\n');
    await runBuild();
  }

  console.log(`\nStarting the servers (${mode.title})…`);
  await Promise.all(REMOTES.map((app) => waitUntilReady(startServer(app))));
  if (stopping) return;
  await waitUntilReady(startServer(SHELL));
  if (stopping) return;

  console.log(
    [
      '',
      `Mesa 42 is up (${mode.title}).`,
      '',
      '  Shell     http://localhost:3000',
      '  Orders    http://localhost:3001',
      '  Products  http://localhost:3002',
      '',
      'Open the shell at http://localhost:3000. Ctrl+C stops the three servers.',
      '',
    ].join('\n'),
  );
}

main().catch((error) => {
  // A build interrupted by Ctrl+C is not an error.
  if (stopping) return;
  console.error(`\n${error instanceof Error ? error.message : error}`);
  void shutdown(1);
});
