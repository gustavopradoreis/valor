import { describe, expect, it } from 'vitest';
import {
  MAX_ITEM_QUANTITY,
  MAX_LABEL_LENGTH,
  addDraftItem,
  advanceOrder,
  changeProductPrice,
  clearDraft,
  confirmDraft,
  groupOrdersByStatus,
  listAvailableProducts,
  removeDraftItem,
  setDraftItemQuantity,
  setDraftLabel,
  setProductAvailability,
  summarizeDraft,
} from './domain';
import { MAX_PRICE_CENTS } from './money';
import { createInitialState } from './seed';
import type { DemoState, Order } from './types';

const NOW = new Date(2026, 2, 14, 12, 30, 5);

function findOrder(state: DemoState, number: number): Order {
  const order = state.orders.find((candidate) => candidate.number === number);
  if (!order) throw new Error(`Order ${number} not found in the test.`);
  return order;
}

function priceOf(state: DemoState, productId: string): number {
  const product = state.products.find((candidate) => candidate.id === productId);
  if (!product) throw new Error(`Product ${productId} not found in the test.`);
  return product.priceCents;
}

type Step = (state: DemoState) => { state: DemoState; result: { ok: boolean } };

function apply(state: DemoState, ...steps: Step[]): DemoState {
  return steps.reduce((current, step) => {
    const transition = step(current);
    expect(transition.result.ok).toBe(true);
    return transition.state;
  }, state);
}

describe('initial data', () => {
  it('has six products and five orders at different stages', () => {
    const state = createInitialState();

    expect(state.products).toHaveLength(6);
    expect(state.orders).toHaveLength(5);
    expect(new Set(state.orders.map((order) => order.status))).toEqual(
      new Set(['new', 'preparing', 'ready', 'delivered']),
    );
  });

  it('has House Burger at $32.00, Fries at $14.50 and order #1042 at $78.50', () => {
    const state = createInitialState();
    const order = findOrder(state, 1042);

    expect(priceOf(state, 'house-burger')).toBe(3200);
    expect(priceOf(state, 'fries')).toBe(1450);
    expect(order.items).toEqual([
      { productId: 'house-burger', name: 'House Burger', unitPriceCents: 3200, quantity: 2 },
      { productId: 'fries', name: 'Fries', unitPriceCents: 1450, quantity: 1 },
    ]);
    expect(order.totalCents).toBe(7850);
  });

  it('is made of new objects on every call', () => {
    const first = createInitialState();
    const second = createInitialState();

    expect(first).toEqual(second);
    expect(first.products[0]).not.toBe(second.products[0]);
    expect(first.orders[0]).not.toBe(second.orders[0]);
  });
});

describe('historical prices', () => {
  it('keep a confirmed order unchanged when the product price changes', () => {
    const initial = createInitialState();
    const state = apply(initial, (s) => changeProductPrice(s, 'house-burger', 3500));

    expect(priceOf(state, 'house-burger')).toBe(3500);
    expect(findOrder(state, 1042).totalCents).toBe(7850);
    expect(findOrder(state, 1042).items[0]?.unitPriceCents).toBe(3200);
    expect(findOrder(state, 1042)).toBe(findOrder(initial, 1042));
  });

  it('record the price in effect at confirmation in the new order', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'house-burger'),
      (s) => changeProductPrice(s, 'house-burger', 3500),
    );

    const confirmed = confirmDraft(state, NOW);
    expect(confirmed.result.ok).toBe(true);
    const created = findOrder(confirmed.state, 1046);
    expect(created.items).toEqual([
      { productId: 'house-burger', name: 'House Burger', unitPriceCents: 3500, quantity: 1 },
    ]);
    expect(created.totalCents).toBe(3500);

    const later = apply(confirmed.state, (s) => changeProductPrice(s, 'house-burger', 4000));
    expect(findOrder(later, 1046).totalCents).toBe(3500);
    expect(findOrder(later, 1042).totalCents).toBe(7850);
  });

  it('reject a zero, negative or fractional price and do not change the state', () => {
    const state = createInitialState();

    for (const price of [0, -100, 12.5, Number.NaN]) {
      const transition = changeProductPrice(state, 'house-burger', price);
      expect(transition.result).toMatchObject({ ok: false, reason: 'invalid-price' });
      expect(transition.state).toBe(state);
    }
  });

  it('reject a price above the limit with a message stating the maximum price', () => {
    const state = createInitialState();

    for (const price of [MAX_PRICE_CENTS + 1, Number.POSITIVE_INFINITY]) {
      const transition = changeProductPrice(state, 'house-burger', price);
      expect(transition.result).toEqual({
        ok: false,
        reason: 'invalid-price',
        message: 'The maximum price is $99,999.99.',
      });
      expect(transition.state).toBe(state);
    }
    expect(changeProductPrice(state, 'house-burger', MAX_PRICE_CENTS).result.ok).toBe(true);
  });

  it('reject an unknown product', () => {
    const state = createInitialState();
    const transition = changeProductPrice(state, 'ghost-product', 1000);

    expect(transition.result).toMatchObject({ ok: false, reason: 'product-not-found' });
    expect(transition.state).toBe(state);
  });

  it('do not create a new state when the price is the same', () => {
    const state = createInitialState();

    expect(changeProductPrice(state, 'house-burger', 3200).state).toBe(state);
  });
});

describe('new order draft', () => {
  it('starts at $32.00 with one House Burger', () => {
    const state = apply(createInitialState(), (s) => addDraftItem(s, 'house-burger'));
    const summary = summarizeDraft(state);

    expect(summary.lines).toHaveLength(1);
    expect(summary.totalCents).toBe(3200);
    expect(summary.canConfirm).toBe(true);
  });

  it('is recalculated with the current price, without storing amounts', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'house-burger'),
      (s) => changeProductPrice(s, 'house-burger', 3500),
    );

    expect(state.draft.items).toEqual([{ productId: 'house-burger', quantity: 1 }]);
    expect(summarizeDraft(state).totalCents).toBe(3500);
    expect(summarizeDraft(state).lines[0]).toMatchObject({
      unitPriceCents: 3500,
      lineTotalCents: 3500,
    });
  });

  it('adds up quantities of the same product on a single line', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'house-burger'),
      (s) => addDraftItem(s, 'house-burger'),
      (s) => addDraftItem(s, 'fries'),
    );
    const summary = summarizeDraft(state);

    expect(state.draft.items).toEqual([
      { productId: 'house-burger', quantity: 2 },
      { productId: 'fries', quantity: 1 },
    ]);
    expect(summary.unitCount).toBe(3);
    expect(summary.totalCents).toBe(7850);
  });

  it('changes the quantity and removes the item when it reaches zero', () => {
    const withThree = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'lemonade'),
      (s) => setDraftItemQuantity(s, 'lemonade', 3),
    );
    expect(summarizeDraft(withThree).totalCents).toBe(2850);

    const emptied = apply(withThree, (s) => setDraftItemQuantity(s, 'lemonade', 0));
    expect(emptied.draft.items).toEqual([]);
  });

  it(`limits each item to ${MAX_ITEM_QUANTITY} units`, () => {
    const full = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'flan'),
      (s) => setDraftItemQuantity(s, 'flan', MAX_ITEM_QUANTITY),
    );

    expect(addDraftItem(full, 'flan').result).toMatchObject({ ok: false, reason: 'quantity-limit' });
    expect(setDraftItemQuantity(full, 'flan', MAX_ITEM_QUANTITY + 1).result).toMatchObject({
      ok: false,
      reason: 'quantity-limit',
    });
    expect(setDraftItemQuantity(full, 'flan', 1.5).result.ok).toBe(false);
  });

  it('rejects changes to an item that is not in the draft', () => {
    const state = createInitialState();

    expect(setDraftItemQuantity(state, 'flan', 2).result).toMatchObject({
      ok: false,
      reason: 'item-not-in-draft',
    });
    expect(removeDraftItem(state, 'flan').state).toBe(state);
  });

  it('stores the label, limited in length, and clears everything at once', () => {
    const labelled = apply(
      createInitialState(),
      (s) => setDraftLabel(s, 'Table 9'),
      (s) => addDraftItem(s, 'flan'),
    );
    expect(labelled.draft.label).toBe('Table 9');

    const long = apply(labelled, (s) => setDraftLabel(s, 'x'.repeat(MAX_LABEL_LENGTH + 10)));
    expect(long.draft.label).toHaveLength(MAX_LABEL_LENGTH);

    const cleared = apply(long, clearDraft);
    expect(cleared.draft).toEqual({ label: '', items: [] });
  });

  it('cannot be confirmed when empty', () => {
    const state = createInitialState();
    const transition = confirmDraft(state, NOW);

    expect(summarizeDraft(state)).toMatchObject({ canConfirm: false, blockedBy: 'empty-draft' });
    expect(transition.result).toMatchObject({ ok: false, reason: 'empty-draft' });
    expect(transition.state).toBe(state);
  });

  it('becomes a new order when confirmed and is empty again', () => {
    const state = apply(
      createInitialState(),
      (s) => setDraftLabel(s, '  Table 9  '),
      (s) => addDraftItem(s, 'crispy-chicken'),
      (s) => addDraftItem(s, 'lemonade'),
    );
    const transition = confirmDraft(state, NOW);

    expect(transition.result).toMatchObject({ ok: true });
    expect(transition.state.orders).toHaveLength(6);
    expect(transition.state.orders.at(-1)).toEqual({
      id: 'order-1046',
      number: 1046,
      label: 'Table 9',
      status: 'new',
      items: [
        { productId: 'crispy-chicken', name: 'Crispy Chicken', unitPriceCents: 2900, quantity: 1 },
        { productId: 'lemonade', name: 'Lemonade', unitPriceCents: 950, quantity: 1 },
      ],
      totalCents: 3850,
      createdAt: '2026-03-14T12:30:05',
    });
    expect(transition.state.draft).toEqual({ label: '', items: [] });
    expect(transition.state.nextOrderNumber).toBe(1047);
  });

  it('uses "Counter" when the label is left blank and numbers orders in sequence', () => {
    const first = confirmDraft(
      apply(createInitialState(), (s) => addDraftItem(s, 'flan')),
      NOW,
    ).state;
    const second = confirmDraft(
      apply(first, (s) => addDraftItem(s, 'flan')),
      NOW,
    ).state;

    expect(findOrder(first, 1046).label).toBe('Counter');
    expect(findOrder(second, 1047).number).toBe(1047);
    expect(second.orders).toHaveLength(7);
  });
});

describe('availability', () => {
  it('removes a paused product from the new order options and brings it back when resumed', () => {
    const paused = apply(createInitialState(), (s) => setProductAvailability(s, 'fries', false));
    expect(listAvailableProducts(paused).map((product) => product.id)).not.toContain('fries');
    expect(listAvailableProducts(paused)).toHaveLength(5);

    const reactivated = apply(paused, (s) => setProductAvailability(s, 'fries', true));
    expect(listAvailableProducts(reactivated).map((product) => product.id)).toContain('fries');
    expect(addDraftItem(reactivated, 'fries').result.ok).toBe(true);
  });

  it('rejects adding a paused product', () => {
    const paused = apply(createInitialState(), (s) => setProductAvailability(s, 'fries', false));
    const transition = addDraftItem(paused, 'fries');

    expect(transition.result).toMatchObject({ ok: false, reason: 'product-unavailable' });
    expect(transition.state).toBe(paused);
  });

  it('warns and blocks confirmation when a draft item is paused', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'house-burger'),
      (s) => addDraftItem(s, 'fries'),
      (s) => setProductAvailability(s, 'fries', false),
    );
    const summary = summarizeDraft(state);

    // The item stays in the draft: the person decides whether to remove it.
    expect(state.draft.items).toHaveLength(2);
    expect(summary.unavailableLines.map((line) => line.name)).toEqual(['Fries']);
    expect(summary).toMatchObject({ canConfirm: false, blockedBy: 'unavailable-items' });

    const transition = confirmDraft(state, NOW);
    expect(transition.result).toMatchObject({ ok: false, reason: 'unavailable-items' });
    expect(transition.result.ok === false && transition.result.message).toContain('Fries');
    expect(transition.state).toBe(state);
  });

  it('unblocks confirmation after the paused item is removed', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'house-burger'),
      (s) => addDraftItem(s, 'fries'),
      (s) => setProductAvailability(s, 'fries', false),
      (s) => removeDraftItem(s, 'fries'),
    );

    expect(summarizeDraft(state)).toMatchObject({ canConfirm: true, blockedBy: null });
    expect(confirmDraft(state, NOW).result.ok).toBe(true);
  });

  it('unblocks confirmation when the product is resumed', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'fries'),
      (s) => setProductAvailability(s, 'fries', false),
      (s) => setProductAvailability(s, 'fries', true),
    );

    expect(summarizeDraft(state).canConfirm).toBe(true);
  });

  it('allows decreasing, but not increasing, the quantity of a paused item', () => {
    const state = apply(
      createInitialState(),
      (s) => addDraftItem(s, 'fries'),
      (s) => setDraftItemQuantity(s, 'fries', 2),
      (s) => setProductAvailability(s, 'fries', false),
    );

    expect(setDraftItemQuantity(state, 'fries', 3).result).toMatchObject({
      ok: false,
      reason: 'product-unavailable',
    });
    expect(setDraftItemQuantity(state, 'fries', 1).result.ok).toBe(true);
  });

  it('does not change confirmed orders that contain the paused product', () => {
    const initial = createInitialState();
    const paused = apply(initial, (s) => setProductAvailability(s, 'fries', false));

    expect(paused.orders).toBe(initial.orders);
    expect(findOrder(paused, 1042).totalCents).toBe(7850);
  });
});

describe('order queue', () => {
  it('advances through New, Preparing, Ready and Delivered, and stops there', () => {
    let state = createInitialState();
    expect(findOrder(state, 1044).status).toBe('new');

    for (const expected of ['preparing', 'ready', 'delivered'] as const) {
      const transition = advanceOrder(state, 'order-1044');
      expect(transition.result).toEqual({ ok: true, value: expected });
      state = transition.state;
      expect(findOrder(state, 1044).status).toBe(expected);
    }

    const finished = advanceOrder(state, 'order-1044');
    expect(finished.result).toMatchObject({ ok: false, reason: 'order-already-delivered' });
    expect(finished.state).toBe(state);
  });

  it('advances only the requested order and preserves amounts', () => {
    const initial = createInitialState();
    const state = advanceOrder(initial, 'order-1042').state;

    expect(findOrder(state, 1042).status).toBe('ready');
    expect(findOrder(state, 1042).totalCents).toBe(7850);
    expect(findOrder(state, 1043)).toBe(findOrder(initial, 1043));
  });

  it('rejects an unknown order', () => {
    const state = createInitialState();

    expect(advanceOrder(state, 'order-9999').result).toMatchObject({
      ok: false,
      reason: 'order-not-found',
    });
  });

  it('groups by stage, keeping arrival order', () => {
    const groups = groupOrdersByStatus(createInitialState().orders);

    expect(groups.new.map((order) => order.number)).toEqual([1044, 1045]);
    expect(groups.preparing.map((order) => order.number)).toEqual([1042]);
    expect(groups.ready.map((order) => order.number)).toEqual([1043]);
    expect(groups.delivered.map((order) => order.number)).toEqual([1041]);
  });
});

describe('main scene of the demo', () => {
  it('draft follows the price, #1042 does not change, paused Fries is blocked and the order joins the queue', () => {
    let state = apply(createInitialState(), (s) => addDraftItem(s, 'house-burger'));
    expect(summarizeDraft(state).totalCents).toBe(3200);

    state = apply(state, (s) => changeProductPrice(s, 'house-burger', 3500));
    expect(summarizeDraft(state).totalCents).toBe(3500);
    expect(findOrder(state, 1042).totalCents).toBe(7850);

    state = apply(state, (s) => setProductAvailability(s, 'fries', false));
    expect(listAvailableProducts(state).some((product) => product.id === 'fries')).toBe(false);
    expect(summarizeDraft(state).canConfirm).toBe(true);

    const confirmed = confirmDraft(state, NOW);
    expect(confirmed.result.ok).toBe(true);
    state = confirmed.state;
    expect(state.orders.map((order) => order.number)).toEqual([1041, 1042, 1043, 1044, 1045, 1046]);
    expect(findOrder(state, 1046)).toMatchObject({ status: 'new', totalCents: 3500 });
    expect(findOrder(state, 1042).totalCents).toBe(7850);
    expect(summarizeDraft(state).lines).toEqual([]);
  });
});
