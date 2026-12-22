import { type Route, expect, test } from '@playwright/test';
import {
  MISSING_MANIFEST_URL,
  ORDERS_MANIFEST_URL,
  ORDERS_ORIGIN,
  PRODUCTS_MANIFEST_URL,
  PRODUCTS_ORIGIN,
  changePrice,
  countDocumentLoads,
  expectStillMounted,
  markMounted,
  openShell,
  orderTotal,
  recordRequests,
  screen,
} from './support';

const refuse = (route: Route) => route.abort('connectionrefused');
const CORS = { 'access-control-allow-origin': '*' };

test.describe('simulated Products failure', () => {
  test('the shell asks for a manifest that does not exist, gets HTTP 404, and only Products fails', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    const documentLoads = countDocumentLoads(page);
    const ui = await openShell(page);
    await ui.architecture.click();

    await ui.openProducts.click();
    await changePrice(ui, 'House Burger', '35.00');
    await ui.pause('Fries').click();
    await ui.addOption('House Burger').click();
    await markMounted(ui.ordersModule);
    await markMounted(ui.header);

    const notFound = page.waitForResponse(MISSING_MANIFEST_URL);
    await ui.simulateFailure.click();
    expect((await notFound).status()).toBe(404);

    await expect(ui.productsFailure).toContainText('Products did not load');
    await expect(ui.productsFailure).toContainText('Simulated failure');
    await expect(ui.productsFailure).toContainText('The manifest request answered HTTP 404.');
    await expect(ui.productsFailure).toContainText('Only this area is affected');
    await expect(ui.productsModule).toHaveCount(0);
    await expect(ui.productsArea).toHaveAttribute('data-status', 'failed');
    await expect(page.getByRole('alert')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(1);
    await expect(ui.controls).toContainText('Simulation on');

    const row = ui.panelRow('products-simulated-failure');
    await expect(row).toHaveAttribute('data-status', 'failed');
    await expect(row).toContainText('simulated failure');
    await expect(row).toContainText('missing-test-manifest.json');

    await expectStillMounted(ui.ordersModule);
    await expectStillMounted(ui.header);
    await expect(ui.ordersArea).toHaveAttribute('data-status', 'loaded');
    await ui.advance(1042, 'Mark as ready').click();
    await expect(ui.order(1042)).toContainText('Ready');
    await ui.advance(1042, 'Mark as delivered').click();
    await expect(ui.order(1042)).toContainText('Delivered');
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
    await ui.confirmOrder.click();
    await expect(orderTotal(ui, 1046)).toHaveText('$35.00');

    // "Try again" is a new request: the rejected attempt is not reused.
    expect(requests.to(MISSING_MANIFEST_URL)).toHaveLength(1);
    const secondNotFound = page.waitForResponse(MISSING_MANIFEST_URL);
    await ui.retry.click();
    expect((await secondNotFound).status()).toBe(404);
    await expect(ui.productsFailure).toContainText('The manifest request answered HTTP 404.');
    await expect(ui.panelCell('products-simulated-failure', 'loadRemote')).toContainText(
      'attempt 2',
    );
    expect(requests.to(MISSING_MANIFEST_URL)).toHaveLength(2);

    // Products had loaded before the simulation: restoring it requests nothing.
    const beforeRestore = requests.mark();
    await ui.restoreProducts.click();
    await expect(ui.productsModule).toBeVisible();
    await expect(ui.priceInput('House Burger')).toHaveValue('35.00');
    await expect(ui.productRow('Fries')).toContainText('Paused');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(ui.simulateFailure).toBeVisible();
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'loaded');

    await ui.addOption('House Burger').click();
    await changePrice(ui, 'House Burger', '36.00');
    await expect(ui.draftTotal).toHaveText('$36.00');
    expect(requests.since(beforeRestore, PRODUCTS_ORIGIN)).toEqual([]);

    await expectStillMounted(ui.ordersModule);
    await expectStillMounted(ui.header);
    expect(documentLoads()).toBe(1);
  });

  test('the simulation can be repeated, and it also works before Products was ever opened', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    const ui = await openShell(page);

    for (const round of [1, 2, 3]) {
      await ui.simulateFailure.click();
      await expect(ui.productsFailure).toContainText('The manifest request answered HTTP 404.');
      expect(requests.to(MISSING_MANIFEST_URL)).toHaveLength(round);

      await ui.restoreProducts.click();
      await expect(ui.productsModule).toBeVisible();
      await expect(ui.productsFailure).toHaveCount(0);
    }
    // Only the first restore had to fetch Products.
    expect(requests.to(PRODUCTS_MANIFEST_URL)).toHaveLength(1);

    await ui.simulateFailure.click();
    await expect(ui.productsFailure).toBeVisible();
    await ui.closeProducts.click();
    await expect(ui.productsArea).toHaveCount(0);
    await expect(ui.restoreProducts).toBeVisible();
    await ui.openProducts.click();
    await expect(ui.productsFailure).toContainText('Simulated failure');
    await ui.restoreProducts.click();
    await expect(ui.productsModule).toBeVisible();
  });
});

test.describe('real loading failures', () => {
  test('with port 3002 blocked from the start, Orders stays usable and Products recovers', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    const documentLoads = countDocumentLoads(page);
    await page.route(`${PRODUCTS_ORIGIN}/**`, refuse);

    const ui = await openShell(page);
    await ui.architecture.click();

    await ui.addOption('House Burger').click();
    await ui.addOption('Fries').click();
    await expect(ui.draftTotal).toHaveText('$46.50');
    await ui.advance(1044, 'Start preparing').click();
    await expect(ui.order(1044)).toContainText('Preparing');
    await markMounted(ui.ordersModule);

    await ui.openProducts.click();
    await expect(ui.productsFailure).toContainText('Products did not load');
    await expect(ui.productsFailure).toContainText(`No response from ${PRODUCTS_ORIGIN}`);
    await expect(ui.productsFailure).not.toContainText('Simulated failure');
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(1);
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'failed');
    await expect(ui.ordersArea).toHaveAttribute('data-status', 'loaded');

    await expectStillMounted(ui.ordersModule);
    await ui.confirmOrder.click();
    await expect(orderTotal(ui, 1046)).toHaveText('$46.50');
    await ui.advance(1044, 'Mark as ready').click();
    await expect(ui.order(1044)).toContainText('Ready');

    expect(requests.to(PRODUCTS_MANIFEST_URL)).toHaveLength(1);
    await ui.retry.click();
    await expect(ui.panelCell('products', 'loadRemote')).toContainText('attempt 2');
    await expect(ui.productsFailure).toContainText(`No response from ${PRODUCTS_ORIGIN}`);
    expect(requests.to(PRODUCTS_MANIFEST_URL)).toHaveLength(2);

    await page.unroute(`${PRODUCTS_ORIGIN}/**`);
    await ui.retry.click();
    await expect(ui.productsModule).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'loaded');
    await expect(ui.panelCell('products', 'loadRemote')).toContainText('attempt 3');

    await ui.addOption('House Burger').click();
    await changePrice(ui, 'House Burger', '35.00');
    await expect(ui.draftTotal).toHaveText('$35.00');
    await expect(orderTotal(ui, 1046)).toHaveText('$46.50');
    await expectStillMounted(ui.ordersModule);
    expect(documentLoads()).toBe(1);
  });

  test('a manifest that never answers is stopped by the time limit, in Products only', async ({
    page,
  }) => {
    test.slow();
    const requests = recordRequests(page);
    const ui = await openShell(page);
    await ui.architecture.click();

    // The request goes out and no answer ever comes back.
    await page.route(PRODUCTS_MANIFEST_URL, () => {});
    const cancelled = page.waitForEvent('requestfailed', {
      predicate: (request) => request.url() === PRODUCTS_MANIFEST_URL,
      timeout: 15_000,
    });
    await ui.openProducts.click();
    await expect(ui.productsArea.getByRole('status')).toHaveText('Loading Products…');
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'loading');

    await ui.addOption('Flan').click();
    await expect(ui.draftTotal).toHaveText('$12.00');
    await ui.advance(1045, 'Start preparing').click();
    await expect(ui.order(1045)).toContainText('Preparing');

    await expect(ui.productsFailure).toContainText(
      'Loading took more than 8 seconds and was stopped.',
      { timeout: 15_000 },
    );
    // The time limit also cancels the request that was still waiting.
    expect((await cancelled).failure()?.errorText).toContain('ERR_ABORTED');
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'failed');
    await expect(ui.ordersArea).toHaveAttribute('data-status', 'loaded');

    await page.unroute(PRODUCTS_MANIFEST_URL);
    await ui.retry.click();
    await expect(ui.productsModule).toBeVisible();
    await expect(ui.panelRow('products')).toHaveAttribute('data-status', 'loaded');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(requests.to(PRODUCTS_MANIFEST_URL)).toHaveLength(2);
  });

  test('with Orders unreachable from the start, the failure stays in the Orders area and Products works', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    await page.route(`${ORDERS_ORIGIN}/**`, refuse);
    const ui = screen(page);
    await page.goto('/');

    await expect(ui.ordersFailure).toContainText('Orders did not load');
    await expect(ui.ordersFailure).toContainText(`No response from ${ORDERS_ORIGIN}`);
    await expect(ui.header).toBeVisible();

    await ui.openProducts.click();
    await changePrice(ui, 'Flan', '13.00');
    await expect(ui.priceInput('Flan')).toHaveValue('13.00');
    await expect(page.getByRole('alert')).toHaveCount(1);
    await markMounted(ui.productsModule);

    await page.unroute(`${ORDERS_ORIGIN}/**`);
    await ui.ordersFailure.getByRole('button', { name: 'Try again' }).click();
    await expect(ui.ordersModule).toBeVisible();
    await expect(ui.addOption('Flan')).toContainText('$13.00');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expectStillMounted(ui.productsModule);
    expect(requests.to(ORDERS_MANIFEST_URL)).toHaveLength(2);
  });

  const BROKEN_PRODUCTS = [
    {
      name: 'a manifest that is not a federation manifest',
      url: PRODUCTS_MANIFEST_URL,
      handler: (route: Route) =>
        route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{}' }),
      summary: 'The response is not a valid federation manifest.',
    },
    {
      name: 'an HTML page in place of the manifest',
      url: PRODUCTS_MANIFEST_URL,
      handler: (route: Route) =>
        route.fulfill({
          status: 200,
          contentType: 'text/html',
          headers: CORS,
          body: '<!doctype html><title>Not the manifest</title>',
        }),
      summary: 'The response is not a valid federation manifest.',
    },
    {
      name: 'HTTP 500 for the manifest',
      url: PRODUCTS_MANIFEST_URL,
      handler: (route: Route) => route.fulfill({ status: 500, headers: CORS, body: 'error' }),
      summary: 'The manifest request answered HTTP 500.',
    },
    {
      name: 'a remoteEntry.js that does not load',
      url: `${PRODUCTS_ORIGIN}/remoteEntry.js`,
      handler: refuse,
      summary: 'The manifest was read, but remoteEntry.js did not load.',
    },
    {
      name: 'a chunk of the module that does not load',
      url: new RegExp(`^${PRODUCTS_ORIGIN}/.*__federation_expose_Products.*\\.js$`),
      handler: refuse,
      summary: 'A chunk of the module did not load.',
    },
  ];

  for (const broken of BROKEN_PRODUCTS) {
    test(`${broken.name} is named in the Products area, and "Try again" recovers`, async ({
      page,
    }) => {
      const requests = recordRequests(page);
      const ui = await openShell(page);
      await markMounted(ui.ordersModule);
      await page.route(broken.url, broken.handler);

      await ui.openProducts.click();
      await expect(ui.productsFailure).toContainText(broken.summary);
      await expect(page.getByRole('alert')).toHaveCount(1);
      await expectStillMounted(ui.ordersModule);

      await page.unroute(broken.url);
      await ui.retry.click();
      await expect(ui.productsModule).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      // Each attempt starts from the manifest: nothing of the failed one is reused.
      expect(requests.to(PRODUCTS_MANIFEST_URL)).toHaveLength(2);
    });
  }
});
