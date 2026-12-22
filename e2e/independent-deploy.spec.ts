import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Page, expect, test } from '@playwright/test';
import { ORDERS_ORIGIN, changePrice, openShell } from './support';

const ordersDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/orders');
const rsbuildCli = path.join(
  path.dirname(
    createRequire(path.join(ordersDir, 'package.json')).resolve('@rsbuild/core/package.json'),
  ),
  'bin',
  'rsbuild.js',
);

let ordersV2Dir = '';

// One build per worker: the tests of this file share it.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  test.setTimeout(120_000);
  ordersV2Dir = mkdtempSync(path.join(os.tmpdir(), 'mesa42-orders-v2-'));
  // The second version of Orders, built on its own: the shell and Products are not rebuilt.
  execFileSync(process.execPath, [rsbuildCli, 'build', '--dist-path', ordersV2Dir], {
    cwd: ordersDir,
    env: { ...process.env, ORDERS_VARIANT: 'v2', ZE_DISABLED: 'true' },
    stdio: 'pipe',
  });
});

test.afterAll(() => {
  if (ordersV2Dir) rmSync(ordersV2Dir, { recursive: true, force: true });
});

// Stands for publishing the new build at the address the shell already asks.
async function publishOrdersV2(page: Page): Promise<void> {
  await page.route(`${ORDERS_ORIGIN}/**`, (route) => {
    const file = path.join(ordersV2Dir, new URL(route.request().url()).pathname);
    if (!existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file, headers: { 'access-control-allow-origin': '*' } });
  });
}

test.describe('deploying Orders on its own', () => {
  test('the second build is the same application, with another version and queue', () => {
    const manifest = JSON.parse(
      readFileSync(path.join(ordersV2Dir, 'mf-manifest.json'), 'utf8'),
    ) as {
      name: string;
      metaData: { buildInfo: { buildVersion: string; buildName: string } };
      exposes: Array<{ path: string }>;
    };
    const bundle = readdirSync(ordersV2Dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(path.join(ordersV2Dir, file), 'utf8'))
      .join('\n');

    expect(manifest.name).toBe('mesa42_orders');
    expect(manifest.metaData.buildInfo).toEqual({
      buildVersion: '2.0.0',
      buildName: 'mesa42-orders',
    });
    expect(manifest.exposes.map((expose) => expose.path)).toEqual(['./Orders']);
    expect(bundle.includes('queue by stage')).toBe(true);
    expect(bundle.includes('queue as a list')).toBe(false);
  });

  test('the shell that was already built shows the new Orders, and Products keeps working with it', async ({
    page,
  }) => {
    const ui = await openShell(page);
    await ui.architecture.click();
    await expect(ui.ordersVariant).toHaveText('Orders v1 queue as a list');
    await expect(ui.panelCell('orders', 'Build version')).toContainText('1.0.0');

    await publishOrdersV2(page);
    await page.reload();

    await expect(ui.ordersVariant).toHaveText('Orders v2 queue by stage');
    await ui.architecture.click();
    await expect(ui.panelCell('orders', 'Build version')).toContainText('2.0.0');
    await expect(ui.panelCell('orders', 'Build version')).toContainText('mesa42_orders');

    const stage = (name: string) => ui.ordersArea.getByRole('region', { name, exact: true });
    for (const name of ['New', 'Preparing', 'Ready', 'Delivered']) {
      await expect(stage(name)).toBeVisible();
    }
    await expect(stage('New').getByRole('article', { name: 'Order 1044' })).toBeVisible();
    await ui.advance(1044, 'Start preparing').click();
    await expect(stage('Preparing').getByRole('article', { name: 'Order 1044' })).toBeVisible();
    await expect(stage('New').getByRole('article', { name: 'Order 1044' })).toHaveCount(0);

    await ui.openProducts.click();
    await expect(ui.panelCell('products', 'Build version')).toContainText('1.0.0');
    await ui.addOption('House Burger').click();
    await changePrice(ui, 'House Burger', '35.00');
    await expect(ui.draftTotal).toHaveText('$35.00');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
