import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type APIRequestContext, expect, test } from '@playwright/test';
import {
  MISSING_MANIFEST_URL,
  ORDERS_MANIFEST_URL,
  ORDERS_ORIGIN,
  PRODUCTS_MANIFEST_URL,
  PRODUCTS_ORIGIN,
  SHELL_ORIGIN,
  changePrice,
  openShell,
  recordRequests,
} from './support';

interface Manifest {
  name: string;
  metaData: {
    globalName: string;
    publicPath: string;
    buildInfo: { buildVersion: string; buildName: string };
    remoteEntry: { name: string; path: string };
  };
  exposes: Array<{
    path: string;
    assets: { js: { sync: string[]; async: string[] }; css: { sync: string[]; async: string[] } };
  }>;
  shared: Array<{ name: string; singleton: boolean; assets: { js: { sync: string[] } } }>;
}

async function fetchManifest(request: APIRequestContext, url: string): Promise<Manifest> {
  const response = await request.get(url);
  expect(response.status(), url).toBe(200);
  return (await response.json()) as Manifest;
}

function exposeAssets(manifest: Manifest): string[] {
  return manifest.exposes.flatMap((expose) => [
    ...expose.assets.js.sync,
    ...expose.assets.js.async,
    ...expose.assets.css.sync,
    ...expose.assets.css.async,
  ]);
}

// The copy of React each remote would use when running on its own.
function ownReactAssets(manifest: Manifest): string[] {
  return manifest.shared.flatMap((shared) => shared.assets.js.sync);
}

const shellDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/shell');
const reactVersion = (
  createRequire(path.join(shellDir, 'package.json'))('react/package.json') as { version: string }
).version;

test.describe('remote builds', () => {
  test('each remote publishes its own manifest, remoteEntry and chunks', async ({ request }) => {
    const orders = await fetchManifest(request, ORDERS_MANIFEST_URL);
    const products = await fetchManifest(request, PRODUCTS_MANIFEST_URL);

    expect([orders.name, products.name]).toEqual(['mesa42_orders', 'mesa42_products']);
    expect(orders.metaData.globalName).toBe('mesa42_orders');
    expect(products.metaData.globalName).toBe('mesa42_products');

    // 'auto': asset URLs follow the address the build is served from.
    expect(orders.metaData.publicPath).toBe('auto');
    expect(products.metaData.publicPath).toBe('auto');

    expect(orders.metaData.buildInfo).toEqual({
      buildVersion: '1.0.0',
      buildName: 'mesa42-orders',
    });
    expect(products.metaData.buildInfo).toEqual({
      buildVersion: '1.0.0',
      buildName: 'mesa42-products',
    });

    expect(orders.exposes.map((expose) => expose.path)).toEqual(['./Orders']);
    expect(products.exposes.map((expose) => expose.path)).toEqual(['./Products']);

    for (const [manifest, origin] of [
      [orders, ORDERS_ORIGIN],
      [products, PRODUCTS_ORIGIN],
    ] as const) {
      for (const file of [manifest.metaData.remoteEntry.name, ...exposeAssets(manifest)]) {
        const response = await request.get(`${origin}/${file}`);
        expect(response.status(), `${origin}/${file}`).toBe(200);
      }
      expect(manifest.shared.map((shared) => [shared.name, shared.singleton]).sort()).toEqual([
        ['react', true],
        ['react-dom', true],
      ]);
    }
  });

  test('the remote servers allow the local shell and answer 404 for what does not exist', async ({
    request,
  }) => {
    const manifest = await request.get(PRODUCTS_MANIFEST_URL, {
      headers: { Origin: SHELL_ORIGIN },
    });
    expect(manifest.headers()['access-control-allow-origin']).toBe(SHELL_ORIGIN);

    expect((await request.get(MISSING_MANIFEST_URL)).status()).toBe(404);
    expect((await request.get(`${ORDERS_ORIGIN}/v2/mf-manifest.json`)).status()).toBe(404);
  });
});

test.describe('loading on demand', () => {
  test('nothing from port 3002 is requested before Products is opened', async ({
    page,
    request,
  }) => {
    const requests = recordRequests(page);
    const ui = await openShell(page);

    await ui.architecture.click();
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'not-requested');
    await ui.panel.getByText('Technical panel', { exact: true }).click();
    await ui.panel.getByText('Technical panel', { exact: true }).click();
    await ui.openProducts.hover();
    await ui.openProducts.focus();
    await ui.addOption('House Burger').click();
    await ui.advance(1044, 'Start preparing').click();
    await expect(ui.order(1044)).toContainText('Preparing');

    expect(requests.to(PRODUCTS_ORIGIN)).toEqual([]);
    const browserEntries = await page.evaluate(
      (origin) =>
        performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((name) => name.startsWith(origin)),
      PRODUCTS_ORIGIN,
    );
    expect(browserEntries).toEqual([]);

    // Until the first request the panel knows only the declared address.
    await expect(ui.panelCell('products', 'Origin')).toHaveText(`${PRODUCTS_ORIGIN}/`);
    for (const column of ['Exposed module', 'Build version', 'loadRemote', 'Files received']) {
      await expect(ui.panelCell('products', column)).toHaveText('');
    }

    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'loaded');

    const manifest = await fetchManifest(request, PRODUCTS_MANIFEST_URL);
    const received = requests.to(PRODUCTS_ORIGIN);
    // One manifest request in the whole test: none slipped in before the click.
    expect(received.filter((url) => url === PRODUCTS_MANIFEST_URL)).toHaveLength(1);
    expect(received).toContain(`${PRODUCTS_ORIGIN}/remoteEntry.js`);
    for (const asset of exposeAssets(manifest)) {
      expect(received).toContain(`${PRODUCTS_ORIGIN}/${asset}`);
    }

    await expect(ui.panelCell('products', 'Exposed module')).toContainText('./Products');
    await expect(ui.panelCell('products', 'Build version')).toContainText('1.0.0');
    await expect(ui.panelCell('products', 'Build version')).toContainText('mesa42_products');
    await expect(ui.panelCell('products', 'loadRemote')).toContainText(/\d+ ms|\d+\.\d s/);
    await expect(ui.panelCell('products', 'Files received')).toContainText('files');
  });

  test('React is loaded once, from the shell: the remotes do not download their own copy', async ({
    page,
    request,
  }) => {
    const requests = recordRequests(page);
    const ui = await openShell(page);
    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();

    for (const origin of [ORDERS_ORIGIN, PRODUCTS_ORIGIN]) {
      const manifest = await fetchManifest(request, `${origin}/mf-manifest.json`);

      const ownReact = ownReactAssets(manifest).map((asset) => `${origin}/${asset}`);
      expect(ownReact.length).toBeGreaterThan(0);
      for (const url of ownReact) expect(requests.to(origin)).not.toContain(url);

      const expected = new Set([
        `${origin}/mf-manifest.json`,
        `${origin}/remoteEntry.js`,
        ...exposeAssets(manifest).map((asset) => `${origin}/${asset}`),
      ]);
      for (const url of requests.to(origin)) expect(expected.has(url), url).toBe(true);
    }

    // The registry of the federation runtime holds one React, provided by the shell.
    const shared = await page.evaluate(() => {
      interface SharedEntry {
        from: string;
        loaded?: boolean;
      }
      interface FederationGlobal {
        __INSTANCES__: Array<{
          name: string;
          shareScopeMap: Record<string, Record<string, Record<string, SharedEntry>>>;
        }>;
      }
      const federation = (window as unknown as { __FEDERATION__: FederationGlobal }).__FEDERATION__;
      const host = federation.__INSTANCES__.find((instance) => instance.name === 'mesa42_shell');
      const scope = host?.shareScopeMap.default ?? {};
      return ['react', 'react-dom'].map((name) =>
        Object.entries(scope[name] ?? {}).map(([version, entry]) => ({
          name,
          version,
          from: entry.from,
          loaded: Boolean(entry.loaded),
        })),
      );
    });
    expect(shared).toEqual([
      [{ name: 'react', version: reactVersion, from: 'mesa42_shell', loaded: true }],
      [{ name: 'react-dom', version: reactVersion, from: 'mesa42_shell', loaded: true }],
    ]);
  });

  test('closing and reopening Products keeps the changes and requests nothing again', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    const ui = await openShell(page);

    await ui.openProducts.click();
    await changePrice(ui, 'House Burger', '35.00');
    await ui.pause('Fries').click();
    await expect(ui.resume('Fries')).toBeVisible();
    const afterFirstOpen = requests.mark();

    await ui.closeProducts.click();
    await expect(ui.productsArea).toHaveCount(0);
    await ui.openProducts.click();

    await expect(ui.priceInput('House Burger')).toHaveValue('35.00');
    await expect(ui.productRow('Fries')).toContainText('Paused');
    // A full interaction in the reopened module, so a late request would have shown up.
    await ui.resume('Fries').click();
    await expect(ui.pause('Fries')).toBeVisible();
    expect(requests.since(afterFirstOpen, PRODUCTS_ORIGIN)).toEqual([]);
  });
});
