import { getInstance } from '@module-federation/enhanced/runtime';

// Addresses live in rsbuild.config.ts only. Entries are read from the federation runtime,
// so the screen shows what is really requested: localhost, or the URLs Zephyr resolved.
export type RemoteId = 'orders' | 'products' | 'products-simulated-failure';

export interface RemoteDefinition {
  id: RemoteId;
  label: string;
  remoteName: string;
  exposedModule: './Orders' | './Products';
  simulated: boolean;
}

export const REMOTES: Readonly<Record<RemoteId, RemoteDefinition>> = {
  orders: {
    id: 'orders',
    label: 'Orders',
    remoteName: 'mesa42_orders',
    exposedModule: './Orders',
    simulated: false,
  },
  products: {
    id: 'products',
    label: 'Products',
    remoteName: 'mesa42_products',
    exposedModule: './Products',
    simulated: false,
  },
  // Used only by the failure simulation: a registration of its own, so the real Products
  // keeps its cache. The runtime rejects a name that starts with a declared remote's name.
  'products-simulated-failure': {
    id: 'products-simulated-failure',
    label: 'Products',
    remoteName: 'mesa42_simulated_products_failure',
    exposedModule: './Products',
    simulated: true,
  },
};

export const REMOTE_IDS = Object.keys(REMOTES) as RemoteId[];

// No build produces this file.
const MISSING_MANIFEST = 'missing-test-manifest.json';

function registeredEntry(remoteName: string): string | null {
  const remote = getInstance()?.options.remotes.find(
    (candidate) => candidate.name === remoteName,
  );
  return remote && 'entry' in remote ? remote.entry : null;
}

// Read on every call: Zephyr's runtime plugin replaces the entry on the first request.
export function entryUrl(id: RemoteId): string | null {
  const remote = REMOTES[id];
  if (!remote.simulated) return registeredEntry(remote.remoteName);

  const products = registeredEntry(REMOTES.products.remoteName);
  return products ? new URL(MISSING_MANIFEST, products).href : null;
}

export function baseUrl(entry: string): string {
  return entry.slice(0, entry.lastIndexOf('/') + 1);
}

export function servedFrom(remote: RemoteDefinition, entry: string | null): string {
  if (entry === null) return '';
  return remote.simulated ? entry : baseUrl(entry);
}
