import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openShell } from './support';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readBundle(dir: string): string {
  const files = readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' });
  const scripts = files.filter((file) => file.endsWith('.js'));
  expect(scripts.length, `JS files in ${dir}`).toBeGreaterThan(0);
  return scripts.map((file) => readFileSync(path.join(root, dir, file), 'utf8')).join('\n');
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(root, file), 'utf8')) as T;
}

// Texts that exist only inside the components of each remote.
const ORDERS_MARKERS = ['Confirm order', 'Add product', 'New order items'];
const PRODUCTS_MARKERS = ['Price updated.', ' on the menu', ' price of '];

test.describe('the builds', () => {
  test('the shell bundle has no copy of the Orders and Products components', () => {
    const shell = readBundle('apps/shell/dist');
    const orders = readBundle('apps/orders/dist');
    const products = readBundle('apps/products/dist');

    // `includes` keeps a failure readable: a string matcher would print the whole bundle.
    expect(shell.includes('View architecture')).toBe(true);
    for (const marker of ORDERS_MARKERS) {
      expect(orders.includes(marker), `"${marker}" in the Orders bundle`).toBe(true);
    }
    for (const marker of PRODUCTS_MARKERS) {
      expect(products.includes(marker), `"${marker}" in the Products bundle`).toBe(true);
    }

    for (const marker of [...ORDERS_MARKERS, ...PRODUCTS_MARKERS]) {
      expect(shell.includes(marker), `"${marker}" in the shell bundle`).toBe(false);
    }
  });

  test('an Orders build carries one queue layout only', () => {
    const orders = readBundle('apps/orders/dist');
    const layouts = ['queue as a list', 'queue by stage'].filter((text) => orders.includes(text));

    expect(layouts).toHaveLength(1);
  });

  test('the shell build declares the remotes that "zephyr:dependencies" resolves', () => {
    const manifest = readJson<{ remotes: Array<{ alias: string }> }>(
      'apps/shell/dist/mf-manifest.json',
    );
    const shellPackage = readJson<{ 'zephyr:dependencies': Record<string, string> }>(
      'apps/shell/package.json',
    );

    expect(manifest.remotes.map((remote) => remote.alias).sort()).toEqual(
      Object.keys(shellPackage['zephyr:dependencies']).sort(),
    );
  });

  test('the screen is a single document, without iframes, with both remotes mounted in it', async ({
    page,
  }) => {
    const ui = await openShell(page);
    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();

    await expect(page.locator('iframe, frame, embed, object')).toHaveCount(0);
    expect(page.frames()).toHaveLength(1);
    await expect(page.locator('#root [data-area="orders"]')).toHaveCount(1);
    await expect(page.locator('#root [data-area="products"]')).toHaveCount(1);
  });
});
