import { describe, expect, it, vi } from 'vitest';
import { DEMO_STORAGE_KEY, type StorageLike, createDemoAdapter, isDemoState } from './adapter';
import { summarizeDraft } from './domain';
import { createInitialState } from './seed';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const fixedClock = () => new Date(2026, 2, 14, 12, 30, 0);

describe('state adapter', () => {
  it('starts with the initial data', () => {
    const adapter = createDemoAdapter();

    expect(adapter.getState()).toEqual(createInitialState());
  });

  it('notifies subscribers on every change and stops after they unsubscribe', () => {
    const adapter = createDemoAdapter();
    const listener = vi.fn();
    const unsubscribe = adapter.subscribe(listener);

    adapter.actions.addDraftItem('house-burger');
    adapter.actions.changeProductPrice('house-burger', 3500);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    adapter.actions.addDraftItem('fries');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps the same state reference when nothing changes', () => {
    const adapter = createDemoAdapter();
    const listener = vi.fn();
    adapter.subscribe(listener);
    const before = adapter.getState();

    // Same price, unknown order and invalid price: no change.
    adapter.actions.changeProductPrice('house-burger', 3200);
    adapter.actions.advanceOrder('order-9999');
    adapter.actions.changeProductPrice('house-burger', 0);

    expect(adapter.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it('returns the outcome of each action without throwing exceptions', () => {
    const adapter = createDemoAdapter({ now: fixedClock });

    expect(adapter.actions.confirmDraft()).toMatchObject({ ok: false, reason: 'empty-draft' });
    expect(adapter.actions.addDraftItem('house-burger')).toEqual({ ok: true, value: undefined });

    const confirmed = adapter.actions.confirmDraft();
    expect(confirmed).toMatchObject({
      ok: true,
      value: { number: 1046, totalCents: 3200, createdAt: '2026-03-14T12:30:00' },
    });
  });

  it('synchronizes two readers of the same instance, like Orders and Products in the shell', () => {
    const adapter = createDemoAdapter();
    let draftTotalSeenByOrders = -1;
    adapter.subscribe(() => {
      draftTotalSeenByOrders = summarizeDraft(adapter.getState()).totalCents;
    });

    adapter.actions.addDraftItem('house-burger');
    expect(draftTotalSeenByOrders).toBe(3200);

    adapter.actions.changeProductPrice('house-burger', 3500);
    expect(draftTotalSeenByOrders).toBe(3500);
  });

  it('gives each standalone instance an independent copy of the same data', () => {
    const orders = createDemoAdapter();
    const products = createDemoAdapter();

    products.actions.changeProductPrice('house-burger', 3500);

    expect(products.getState().products[0]?.priceCents).toBe(3500);
    expect(orders.getState().products[0]?.priceCents).toBe(3200);
  });
});

describe('persistence', () => {
  it('stores every change and reads it back in a new instance', () => {
    const storage = createMemoryStorage();
    const first = createDemoAdapter({ storage, now: fixedClock });

    first.actions.changeProductPrice('house-burger', 3500);
    first.actions.setProductAvailability('fries', false);
    first.actions.addDraftItem('house-burger');
    first.actions.advanceOrder('order-1044');

    const second = createDemoAdapter({ storage });
    expect(second.getState()).toEqual(first.getState());
    expect(summarizeDraft(second.getState()).totalCents).toBe(3500);
  });

  it('stores nothing when there is no change', () => {
    const storage = createMemoryStorage();
    createDemoAdapter({ storage });

    expect(storage.data.size).toBe(0);
  });

  it('uses the default key or the given key', () => {
    const storage = createMemoryStorage();
    createDemoAdapter({ storage }).actions.addDraftItem('flan');
    createDemoAdapter({ storage, storageKey: 'another-key' }).actions.addDraftItem('flan');

    expect([...storage.data.keys()]).toEqual([DEMO_STORAGE_KEY, 'another-key']);
  });

  it.each([
    ['text that is not JSON', '{{{'],
    ['unknown version', JSON.stringify({ version: 99, state: createInitialState() })],
    ['incomplete state', JSON.stringify({ version: 1, state: { products: [] } })],
    [
      'negative price',
      JSON.stringify({
        version: 1,
        state: {
          ...createInitialState(),
          products: [{ id: 'x', name: 'X', description: '', priceCents: -1, available: true }],
        },
      }),
    ],
  ])('ignores invalid stored data: %s', (_case, raw) => {
    const storage = createMemoryStorage({ [DEMO_STORAGE_KEY]: raw });
    const adapter = createDemoAdapter({ storage });

    expect(adapter.getState()).toEqual(createInitialState());
  });

  it('keeps working in memory when storage fails', () => {
    const failing: StorageLike = {
      getItem: () => {
        throw new Error('no access');
      },
      setItem: () => {
        throw new Error('no space');
      },
      removeItem: () => {
        throw new Error('no access');
      },
    };
    const adapter = createDemoAdapter({ storage: failing });

    expect(adapter.actions.addDraftItem('flan').ok).toBe(true);
    expect(adapter.getState().draft.items).toHaveLength(1);
    expect(() => adapter.reset()).not.toThrow();
  });

  it('restores the initial data, deletes what was stored and notifies subscribers', () => {
    const storage = createMemoryStorage();
    const adapter = createDemoAdapter({ storage });
    adapter.actions.changeProductPrice('house-burger', 3500);
    adapter.actions.addDraftItem('house-burger');
    const listener = vi.fn();
    adapter.subscribe(listener);

    adapter.reset();

    expect(adapter.getState()).toEqual(createInitialState());
    expect(storage.data.has(DEMO_STORAGE_KEY)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(createDemoAdapter({ storage }).getState()).toEqual(createInitialState());
  });
});

describe('isDemoState', () => {
  it('accepts the initial data', () => {
    expect(isDemoState(createInitialState())).toBe(true);
  });

  it('rejects unexpected shapes', () => {
    const state = createInitialState();

    expect(isDemoState(null)).toBe(false);
    expect(isDemoState('state')).toBe(false);
    expect(isDemoState({ ...state, nextOrderNumber: 0 })).toBe(false);
    expect(isDemoState({ ...state, draft: { label: 1, items: [] } })).toBe(false);
    expect(isDemoState({ ...state, orders: [{ ...state.orders[0], status: 'canceled' }] })).toBe(
      false,
    );
    expect(
      isDemoState({ ...state, draft: { label: '', items: [{ productId: 'flan', quantity: 0 }] } }),
    ).toBe(false);
  });
});
