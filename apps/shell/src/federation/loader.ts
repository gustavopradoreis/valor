import type { RemoteModule } from '@mesa42/shared';
import {
  type ModuleFederationRuntimePlugin,
  getInstance,
  loadRemote,
  registerPlugins,
  registerRemotes,
} from '@module-federation/enhanced/runtime';
import { type LazyExoticComponent, lazy } from 'react';
import {
  REMOTES,
  REMOTE_IDS,
  type RemoteDefinition,
  type RemoteId,
  baseUrl,
  entryUrl,
} from './remotes';

export const LOAD_TIMEOUT_MS = 8000;

export type RemoteStatus = 'not-requested' | 'loading' | 'loaded' | 'failed';

export interface ManifestInfo {
  url: string;
  containerName: string;
  buildName: string;
  buildVersion: string;
  pluginVersion: string;
  remoteEntry: string;
  exposes: Array<{ path: string; chunks: string[] }>;
}

export type FailureKind =
  | 'http'
  | 'network'
  | 'invalid-manifest'
  | 'timeout'
  | 'remote-entry'
  | 'chunk'
  | 'contract'
  | 'render'
  | 'unknown';

export interface RemoteFailure {
  kind: FailureKind;
  summary: string;
  detail: string;
  httpStatus: number | null;
}

export interface ReceivedResource {
  url: string;
  file: string;
  kind: 'manifest' | 'remoteEntry' | 'JS chunk' | 'CSS' | 'other';
  requests: number;
  sizeBytes: number | null;
  httpStatus: number | null;
}

export interface RemoteRecord {
  status: RemoteStatus;
  attempts: number;
  // Bumped on every retry: each generation gets a lazy component of its own.
  generation: number;
  durationMs: number | null;
  entryUrl: string | null;
  manifest: ManifestInfo | null;
  failure: RemoteFailure | null;
  received: ReceivedResource[];
}

export type LoaderSnapshot = Readonly<Record<RemoteId, RemoteRecord>>;

export type RemoteComponent = LazyExoticComponent<RemoteModule['default']>;

class LoadTimeoutError extends Error {
  override name = 'LoadTimeoutError';
}

class RemoteContractError extends Error {
  override name = 'RemoteContractError';
}

function emptyRecord(id: RemoteId): RemoteRecord {
  return {
    status: 'not-requested',
    attempts: 0,
    generation: 0,
    durationMs: null,
    entryUrl: entryUrl(id),
    manifest: null,
    failure: null,
    received: [],
  };
}

let snapshot: LoaderSnapshot = {
  orders: emptyRecord('orders'),
  products: emptyRecord('products'),
  'products-simulated-failure': emptyRecord('products-simulated-failure'),
};

const listeners = new Set<() => void>();

function patch(id: RemoteId, changes: Partial<RemoteRecord>) {
  snapshot = { ...snapshot, [id]: { ...snapshot[id], ...changes } };
  for (const listener of [...listeners]) listener();
}

interface ManifestOutcome {
  failed: boolean;
  httpStatus: number | null;
  info: ManifestInfo | null;
}

interface Attempt {
  // Aborted on timeout or when a newer attempt starts: cancels the manifest request.
  controller: AbortController;
  manifest: ManifestOutcome | null;
}

const attempts = new Map<RemoteId, Attempt>();

function findRemote(remoteName: string | undefined): RemoteDefinition | undefined {
  return REMOTE_IDS.map((id) => REMOTES[id]).find((remote) => remote.remoteName === remoteName);
}

// Records what the runtime really does with each remote: the technical panel shows it.
// It also makes the manifest request itself, so that an attempt can cancel it.
const observerPlugin: ModuleFederationRuntimePlugin = {
  name: 'mesa42-observer',

  // Runs after the plugins the build registered, Zephyr's included: the entry is final here.
  beforeRequest(args) {
    const remote = findRemote(args.id.split('/')[0]);
    const entry = remote && entryUrl(remote.id);
    if (remote && entry !== snapshot[remote.id].entryUrl) patch(remote.id, { entryUrl: entry });
    return args;
  },

  fetch(url, init, remoteInfo) {
    const remote = findRemote(remoteInfo?.name);
    const attempt = remote && attempts.get(remote.id);
    if (!attempt) return;
    return fetch(url, { ...init, signal: attempt.controller.signal });
  },

  afterLoadManifest({ manifestUrl, moduleInfo, manifestJson, response, error }) {
    const remote = findRemote(moduleInfo.name);
    const attempt = remote && attempts.get(remote.id);
    if (!attempt) return;

    const meta = manifestJson?.metaData;
    attempt.manifest = {
      failed: Boolean(error),
      httpStatus: response?.status ?? null,
      info:
        !error && manifestJson && meta
          ? {
              url: manifestUrl,
              containerName: meta.globalName,
              buildName: meta.buildInfo.buildName,
              buildVersion: meta.buildInfo.buildVersion,
              pluginVersion: meta.pluginVersion ?? '',
              remoteEntry: `${meta.remoteEntry.path}${meta.remoteEntry.name}`,
              exposes: manifestJson.exposes.map((expose) => ({
                path: expose.path ?? `./${expose.name}`,
                chunks: [
                  ...expose.assets.js.sync,
                  ...expose.assets.js.async,
                  ...expose.assets.css.sync,
                  ...expose.assets.css.async,
                ],
              })),
            }
          : null,
    };
  },
};

function stripQuery(url: string): string {
  return url.split(/[?#]/)[0] ?? url;
}

function findOwner(url: string): RemoteDefinition | null {
  // The simulated manifest sits in the folder of the real Products: only an exact match
  // tells the two apart.
  const exact = REMOTE_IDS.find((id) => snapshot[id].entryUrl === url);
  if (exact) return REMOTES[exact];

  return (
    REMOTE_IDS.map((id) => REMOTES[id]).find((remote) => {
      const entry = snapshot[remote.id].entryUrl;
      return !remote.simulated && entry !== null && url.startsWith(baseUrl(entry));
    }) ?? null
  );
}

function resourceKind(file: string): ReceivedResource['kind'] {
  if (file.endsWith('.json')) return 'manifest';
  if (file.endsWith('remoteEntry.js')) return 'remoteEntry';
  if (file.endsWith('.js')) return 'JS chunk';
  if (file.endsWith('.css')) return 'CSS';
  return 'other';
}

function recordResources(entries: PerformanceEntry[]) {
  const touched = new Map<RemoteId, ReceivedResource[]>();

  for (const entry of entries as PerformanceResourceTiming[]) {
    const url = stripQuery(entry.name);
    const owner = findOwner(url);
    const ownerEntry = owner && snapshot[owner.id].entryUrl;
    if (!owner || !ownerEntry) continue;

    const list = touched.get(owner.id) ?? [...snapshot[owner.id].received];
    const size = entry.decodedBodySize || entry.encodedBodySize || null;
    const httpStatus = entry.responseStatus || null;
    const index = list.findIndex((resource) => resource.url === url);
    const previous = list[index];

    if (previous) {
      list[index] = {
        ...previous,
        requests: previous.requests + 1,
        sizeBytes: size ?? previous.sizeBytes,
        httpStatus: httpStatus ?? previous.httpStatus,
      };
    } else {
      const file = url.slice(baseUrl(ownerEntry).length);
      list.push({ url, file, kind: resourceKind(file), requests: 1, sizeBytes: size, httpStatus });
    }
    touched.set(owner.id, list);
  }

  for (const [id, received] of touched) patch(id, { received });
}

let observing = false;

function startObserving() {
  if (observing) return;
  observing = true;
  registerPlugins([observerPlugin]);

  if (typeof PerformanceObserver !== 'undefined') {
    try {
      new PerformanceObserver((list) => recordResources(list.getEntries())).observe({
        type: 'resource',
        buffered: true,
      });
    } catch {
      // No Resource Timing: the panel goes without the list of received files.
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(onTimeout()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The runtime identifies its errors only by a documented code inside the message.
const ENTRY_NOT_LOADED_CODE = 'RUNTIME-008';

function describeFailure(entry: string | null, error: unknown, attempt: Attempt): RemoteFailure {
  const detail = errorMessage(error);
  const outcome = attempt.manifest;
  const base = { detail, httpStatus: outcome?.httpStatus ?? null };

  if (error instanceof LoadTimeoutError) {
    return {
      ...base,
      kind: 'timeout',
      summary: `Loading took more than ${LOAD_TIMEOUT_MS / 1000} seconds and was stopped.`,
    };
  }
  if (error instanceof RemoteContractError) {
    return {
      ...base,
      kind: 'contract',
      summary: 'The module loaded, but it does not expose a component.',
    };
  }
  if (outcome?.failed) {
    if (outcome.httpStatus === null) {
      const origin = entry ? new URL(entry).origin : 'the remote';
      return {
        ...base,
        kind: 'network',
        summary: `No response from ${origin}. The server of this remote cannot be reached.`,
      };
    }
    if (outcome.httpStatus >= 400) {
      return {
        ...base,
        kind: 'http',
        summary: `The manifest request answered HTTP ${outcome.httpStatus}.`,
      };
    }
    return {
      ...base,
      kind: 'invalid-manifest',
      summary: 'The response is not a valid federation manifest.',
    };
  }
  if (detail.includes(ENTRY_NOT_LOADED_CODE)) {
    return {
      ...base,
      kind: 'remote-entry',
      summary: outcome
        ? 'The manifest was read, but remoteEntry.js did not load.'
        : 'The remote entry did not load.',
    };
  }
  if (error instanceof Error && error.name === 'ChunkLoadError') {
    return { ...base, kind: 'chunk', summary: 'A chunk of the module did not load.' };
  }
  return { ...base, kind: 'unknown', summary: 'The module could not be loaded.' };
}

// Single exit point for failures: the console here, a monitoring service in a product.
function reportFailure(id: RemoteId, failure: RemoteFailure) {
  console.error(`[mesa42] ${REMOTES[id].remoteName} failed (${failure.kind}): ${failure.summary}`, {
    entry: snapshot[id].entryUrl,
    detail: failure.detail,
  });
}

// Declared remotes are registered by the build; the simulation is registered here. After a
// failure the registration is replaced ("force"), which makes the runtime drop what it
// cached. A remote that loaded is never registered again.
function prepareRegistration(remote: RemoteDefinition, afterFailure: boolean) {
  const entry = entryUrl(remote.id);
  if (!entry) {
    throw new Error(`${remote.remoteName} has no entry in the federation configuration.`);
  }

  const registered = getInstance()?.options.remotes.find(
    (candidate) => candidate.name === remote.remoteName,
  );
  if (!registered) {
    registerRemotes([{ name: remote.remoteName, entry }]);
  } else if (afterFailure) {
    registerRemotes([{ ...registered, entry }], { force: true });
  }
}

// memo() and forwardRef() return objects, not functions.
function isComponent(value: unknown): value is RemoteModule['default'] {
  return (
    typeof value === 'function' ||
    (typeof value === 'object' && value !== null && '$$typeof' in value)
  );
}

async function loadRemoteModule(id: RemoteId, afterFailure: boolean): Promise<RemoteModule> {
  startObserving();

  const remote = REMOTES[id];
  attempts.get(id)?.controller.abort();
  const attempt: Attempt = { controller: new AbortController(), manifest: null };
  attempts.set(id, attempt);
  const isCurrent = () => attempts.get(id) === attempt;

  patch(id, {
    status: 'loading',
    attempts: snapshot[id].attempts + 1,
    manifest: null,
    failure: null,
  });

  const requestId = `${remote.remoteName}/${remote.exposedModule.replace('./', '')}`;
  const startedAt = performance.now();

  try {
    prepareRegistration(remote, afterFailure);

    const module = await withTimeout(loadRemote<RemoteModule>(requestId), LOAD_TIMEOUT_MS, () => {
      attempt.controller.abort();
      return new LoadTimeoutError(
        `${remote.label} did not answer within ${LOAD_TIMEOUT_MS / 1000} s.`,
      );
    });
    if (!module || !isComponent(module.default)) {
      throw new RemoteContractError(`${requestId} has no component as its default export.`);
    }
    if (isCurrent()) {
      patch(id, {
        status: 'loaded',
        durationMs: performance.now() - startedAt,
        entryUrl: entryUrl(id),
        manifest: attempt.manifest?.info ?? null,
      });
    }
    return module;
  } catch (error) {
    if (isCurrent()) {
      const failure = describeFailure(entryUrl(id), error, attempt);
      patch(id, {
        status: 'failed',
        durationMs: performance.now() - startedAt,
        entryUrl: entryUrl(id),
        manifest: attempt.manifest?.info ?? null,
        failure,
      });
      reportFailure(id, failure);
    }
    throw error;
  }
}

export interface HostInfo {
  name: string;
  buildVersion: string | null;
}

export function getHostInfo(): HostInfo | null {
  const instance = getInstance();
  if (!instance) return null;
  // The id has the form "name:version".
  const buildVersion = instance.options.id?.split(':')[1];
  return { name: instance.name, buildVersion: buildVersion || null };
}

const components = new Map<string, RemoteComponent>();

export const remoteLoader = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  getSnapshot(): LoaderSnapshot {
    return snapshot;
  },

  component(id: RemoteId, generation: number): RemoteComponent {
    const key = `${id}#${generation}`;
    let component = components.get(key);
    if (!component) {
      // A generation above zero only exists after a failed attempt.
      const afterFailure = generation > 0;
      // The microtask keeps the state update out of React's render phase.
      component = lazy(() => Promise.resolve().then(() => loadRemoteModule(id, afterFailure)));
      components.set(key, component);
    }
    return component;
  },

  // Only a failed remote starts over; one that loaded is left alone.
  retry(id: RemoteId) {
    if (snapshot[id].status !== 'failed') return;
    patch(id, { generation: snapshot[id].generation + 1 });
  },

  reportRenderFailure(id: RemoteId, error: unknown) {
    if (snapshot[id].status !== 'loaded') return;
    const failure: RemoteFailure = {
      kind: 'render',
      summary: 'The module loaded, but it failed while rendering.',
      detail: errorMessage(error),
      httpStatus: null,
    };
    patch(id, { status: 'failed', failure });
    reportFailure(id, failure);
  },
};
