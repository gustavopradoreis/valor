import { expect, test } from '@playwright/test';
import {
  changePrice,
  countDocumentLoads,
  expectStillMounted,
  markMounted,
  openShell,
  orderTotal,
  screen,
} from './support';

test.describe('main scene', () => {
  test('the screen opens with the scene data: six products, five orders and #1042 at $78.50', async ({
    page,
  }) => {
    const ui = await openShell(page);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mesa 42 · Downtown');
    await expect(ui.header).toContainText('Demo with fictional data');
    await expect(page).toHaveTitle(/Mesa 42/);

    await expect(ui.orders).toHaveCount(5);
    await expect(ui.order(1041)).toContainText('Delivered');
    await expect(ui.order(1042)).toContainText('Preparing');
    await expect(ui.order(1043)).toContainText('Ready');
    await expect(ui.order(1044)).toContainText('New');
    await expect(ui.order(1045)).toContainText('New');

    const order = ui.order(1042);
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
    const lines = order.getByRole('listitem');
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toContainText('2 × House Burger');
    await expect(lines.nth(0)).toContainText('$32.00 each');
    await expect(lines.nth(0)).toContainText('$64.00');
    await expect(lines.nth(1)).toContainText('1 × Fries');
    await expect(lines.nth(1)).toContainText('$14.50 each');

    const toggle = ui.order(1044).getByRole('button', { name: /^Items in order 1044/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(ui.order(1044).getByRole('listitem')).toHaveText([
      /1 × House Burger.*\$32\.00 each.*\$32\.00/,
      /2 × Lemonade.*\$9\.50 each.*\$19\.00/,
    ]);

    await expect(ui.newOrder.getByRole('button', { name: /^Add / })).toHaveCount(6);
    await expect(ui.addOption('House Burger')).toContainText('$32.00');
    await expect(ui.addOption('Fries')).toContainText('$14.50');
  });

  test('the draft follows the current price and a confirmed order keeps the price it was confirmed at', async ({
    page,
  }) => {
    const documentLoads = countDocumentLoads(page);
    const ui = await openShell(page);

    await ui.addOption('House Burger').click();
    await expect(ui.draftTotal).toHaveText('$32.00');
    await markMounted(ui.newOrder);
    await markMounted(ui.ordersModule);

    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();
    await expectStillMounted(ui.newOrder);
    await expectStillMounted(ui.ordersModule);
    await expect(ui.order(1042)).toBeVisible();

    await changePrice(ui, 'House Burger', '35.00');
    await expect(ui.productsArea.getByRole('status')).toHaveText(
      'Price updated. Orders already confirmed keep the previous price.',
    );
    await expect(ui.draftTotal).toHaveText('$35.00');
    await expect(ui.draftItems).toContainText('$35.00 each');
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
    await expect(ui.order(1042)).toContainText('$32.00 each');

    await ui.newOrder.getByLabel('Label').fill('Table 9');
    await ui.confirmOrder.click();
    await expect(ui.newOrder.getByRole('status').filter({ hasText: 'confirmed' })).toHaveText(
      'Order #1046 confirmed. Recorded total: $35.00.',
    );
    await expect(ui.orders).toHaveCount(6);
    await expect(ui.order(1046)).toContainText('Table 9');
    await expect(ui.order(1046)).toContainText('New');
    await expect(orderTotal(ui, 1046)).toHaveText('$35.00');
    await expect(ui.draftTotal).toHaveText('$0.00');
    await expect(ui.confirmOrder).toBeDisabled();

    await changePrice(ui, 'House Burger', '40.00');
    await expect(ui.addOption('House Burger')).toContainText('$40.00');
    await expect(orderTotal(ui, 1046)).toHaveText('$35.00');
    await expect(ui.order(1046)).toContainText('$35.00 each');
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');

    expect(documentLoads()).toBe(1);
    await expectStillMounted(ui.ordersModule);
  });

  test('pausing Fries removes it from the options and blocks the draft that had it; resuming unblocks it', async ({
    page,
  }) => {
    const ui = await openShell(page);
    await ui.addOption('House Burger').click();
    await ui.addOption('Fries').click();
    await ui.newOrder.getByRole('button', { name: 'Increase Fries' }).click();
    await expect(ui.draftTotal).toHaveText('$61.00');

    await ui.openProducts.click();
    await ui.pause('Fries').click();
    await expect(ui.productRow('Fries')).toContainText('Paused');
    await expect(ui.productsModule).toContainText('6 on the menu, 1 paused');

    await expect(ui.addOption('Fries')).toHaveCount(0);
    await expect(ui.newOrder.getByRole('button', { name: /^Add / })).toHaveCount(5);
    const warning = ui.newOrder.getByRole('alert');
    await expect(warning).toHaveText(
      'Fries is now unavailable. Remove the item to confirm the order.',
    );
    await expect(ui.draftItems).toContainText('Unavailable');
    await expect(ui.draftItems).toContainText('2 × Fries');
    await expect(ui.confirmOrder).toBeDisabled();
    await expect(ui.newOrder.getByRole('button', { name: 'Increase Fries' })).toHaveCount(0);

    await ui.resume('Fries').click();
    await expect(ui.addOption('Fries')).toBeVisible();
    await expect(warning).toHaveCount(0);
    await expect(ui.confirmOrder).toBeEnabled();

    await ui.pause('Fries').click();
    await expect(ui.confirmOrder).toBeDisabled();
    await ui.newOrder.getByRole('button', { name: 'Remove Fries' }).click();
    await expect(warning).toHaveCount(0);
    await expect(ui.draftTotal).toHaveText('$32.00');
    await ui.confirmOrder.click();
    await expect(orderTotal(ui, 1046)).toHaveText('$32.00');

    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
    await expect(ui.order(1042)).toContainText('1 × Fries');
  });

  test('an order advances from New to Delivered, one stage at a time', async ({ page }) => {
    const ui = await openShell(page);
    const order = ui.order(1045);

    await expect(order).toContainText('New');
    await ui.advance(1045, 'Start preparing').click();
    await expect(order).toContainText('Preparing');
    await ui.advance(1045, 'Mark as ready').click();
    await expect(order).toContainText('Ready');
    await ui.advance(1045, 'Mark as delivered').click();
    await expect(order).toContainText('Delivered');
    await expect(order.getByRole('button', { name: /order 1045$/ })).toHaveCount(0);
    await expect(orderTotal(ui, 1045)).toHaveText('$24.00');
  });

  test('Products validates the price: it must be an amount in dollars greater than zero', async ({
    page,
  }) => {
    const ui = await openShell(page);
    await ui.addOption('House Burger').click();
    await ui.openProducts.click();
    const input = ui.priceInput('House Burger');
    const error = ui.productRow('House Burger').getByRole('alert');

    for (const [typed, message] of [
      ['0', 'The price must be greater than zero.'],
      ['0.00', 'The price must be greater than zero.'],
      ['-5', 'Enter an amount in dollars, for example 35.00.'],
      ['abc', 'Enter an amount in dollars, for example 35.00.'],
      ['', 'Enter an amount in dollars, for example 35.00.'],
      ['12.345', 'Enter an amount in dollars, for example 35.00.'],
    ] as const) {
      await input.fill(typed);
      await input.press('Enter');
      await expect(error).toHaveText(message);
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(ui.draftTotal).toHaveText('$32.00');
      await expect(ui.addOption('House Burger')).toContainText('$32.00');
    }

    await input.fill('$35');
    await input.press('Enter');
    await expect(error).toHaveCount(0);
    await expect(input).toHaveValue('35.00');
    await expect(ui.draftTotal).toHaveText('$35.00');

    await expect(ui.savePrice('House Burger')).toBeDisabled();
  });

  test('the data is saved in the browser and comes back after a reload', async ({ page }) => {
    const ui = await openShell(page);
    await ui.openProducts.click();
    await changePrice(ui, 'House Burger', '35.00');
    await ui.pause('Fries').click();
    await ui.newOrder.getByLabel('Label').fill('Table 5');
    await ui.addOption('House Burger').click();
    await ui.advance(1044, 'Start preparing').click();
    await expect(ui.order(1044)).toContainText('Preparing');

    await page.reload();
    const reloaded = screen(page);
    await expect(reloaded.ordersModule).toBeVisible();

    await expect(reloaded.draftTotal).toHaveText('$35.00');
    await expect(reloaded.newOrder.getByLabel('Label')).toHaveValue('Table 5');
    await expect(reloaded.addOption('Fries')).toHaveCount(0);
    await expect(reloaded.order(1044)).toContainText('Preparing');
    await expect(orderTotal(reloaded, 1042)).toHaveText('$78.50');
    // Interface state is not saved: the Products panel starts closed.
    await expect(reloaded.productsArea).toHaveCount(0);

    await reloaded.openProducts.click();
    await expect(reloaded.priceInput('House Burger')).toHaveValue('35.00');
    await expect(reloaded.productRow('Fries')).toContainText('Paused');
  });
});
