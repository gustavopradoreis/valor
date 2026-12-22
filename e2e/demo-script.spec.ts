import { type Page, expect, test } from '@playwright/test';
import {
  PRODUCTS_ORIGIN,
  type Screen,
  changePrice,
  countDocumentLoads,
  openShell,
  orderTotal,
  recordRequests,
} from './support';

test('two-minute script, without editing code or going back to the terminal', async ({ page }) => {
  const requests = recordRequests(page);
  const documentLoads = countDocumentLoads(page);
  const ui = await openShell(page);
  expect(documentLoads()).toBe(1);

  await test.step('0–20 s: architecture on show and an order with one burger', async () => {
    await ui.architecture.click();
    await expect(ui.panelRow('orders')).toContainText('loaded');
    await expect(ui.panelRow('products')).toContainText('not requested');

    await ui.addOption('House Burger').click();
    await expect(ui.draftTotal).toHaveText('$32.00');

    expect(requests.to(PRODUCTS_ORIGIN)).toEqual([]);
  });

  await test.step('20–55 s: Products opens, the burger goes to $35.00 and Fries is paused', async () => {
    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();
    await expect(ui.panelRow('products')).toContainText('loaded');
    await expect(ui.order(1042)).toBeVisible();
    await expect(ui.newOrder).toBeVisible();

    await changePrice(ui, 'House Burger', '35.00');
    await expect(ui.draftTotal).toHaveText('$35.00');
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');

    await ui.pause('Fries').click();
    await expect(ui.addOption('Fries')).toHaveCount(0);
    await expect(ui.addOption('House Burger')).toContainText('$35.00');
  });

  await test.step('55–70 s: the order is confirmed at the new price', async () => {
    await ui.confirmOrder.click();
    await expect(ui.newOrder.getByRole('status').filter({ hasText: 'confirmed' })).toHaveText(
      'Order #1046 confirmed. Recorded total: $35.00.',
    );
    await expect(ui.orders).toHaveCount(6);
    await expect(orderTotal(ui, 1046)).toHaveText('$35.00');
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
  });

  await test.step('70–105 s: Products fails alone, an order advances and Products comes back', async () => {
    await ui.simulateFailure.click();
    await expect(ui.productsFailure).toContainText('Products did not load');
    await expect(ui.productsFailure).toContainText('Simulated failure');
    await expect(ui.productsFailure).toContainText('HTTP 404');
    await expect(ui.retry).toBeVisible();

    await ui.advance(1044, 'Start preparing').click();
    await expect(ui.order(1044)).toContainText('Preparing');

    await ui.restoreProducts.click();
    await expect(ui.productsModule).toBeVisible();
    await expect(ui.priceInput('House Burger')).toHaveValue('35.00');
    await expect(ui.productRow('Fries')).toContainText('Paused');
  });

  // Reset demo, next, is the only step that reloads the page.
  expect(documentLoads()).toBe(1);

  await test.step('105–120 s: the demo goes back to the start', async () => {
    await ui.resetDemo.click();
    await expectInitialScreen(page, ui);
  });

  await test.step('and the script can be repeated', async () => {
    await ui.addOption('House Burger').click();
    await expect(ui.draftTotal).toHaveText('$32.00');
    await ui.openProducts.click();
    await changePrice(ui, 'House Burger', '35.00');
    await expect(ui.draftTotal).toHaveText('$35.00');
    await ui.confirmOrder.click();
    await expect(orderTotal(ui, 1046)).toHaveText('$35.00');
  });

  // The demo works offline: every request went to one of the three local servers.
  const outside = requests
    .to('')
    .filter((url) => !/^http:\/\/localhost:300[012]\//.test(url) && !/^(data|blob):/.test(url));
  expect(outside).toEqual([]);
});

async function expectInitialScreen(page: Page, ui: Screen) {
  await expect(ui.ordersVariant).toHaveText('Orders v1 queue as a list');
  await expect(ui.orders).toHaveCount(5);
  await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
  await expect(ui.draftTotal).toHaveText('$0.00');
  await expect(ui.addOption('House Burger')).toContainText('$32.00');
  await expect(ui.addOption('Fries')).toContainText('$14.50');

  await expect(ui.productsArea).toHaveCount(0);
  await expect(ui.openProducts).toHaveAttribute('aria-expanded', 'false');
  await expect(ui.simulateFailure).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(ui.architecture).toHaveAttribute('aria-pressed', 'false');
}

test('Reset demo also undoes the simulated failure and the saved data', async ({ page }) => {
  const ui = await openShell(page);

  await ui.addOption('Flan').click();
  await ui.advance(1045, 'Start preparing').click();
  await ui.simulateFailure.click();
  await expect(ui.productsFailure).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('mesa42.demo.state')))
    .not.toBeNull();

  await ui.resetDemo.click();

  await expectInitialScreen(page, ui);
  expect(await page.evaluate(() => window.localStorage.getItem('mesa42.demo.state'))).toBeNull();
  await expect(ui.order(1045)).toContainText('New');
});
