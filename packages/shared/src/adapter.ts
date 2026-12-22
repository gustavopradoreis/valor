import type { ComponentType } from 'react';
import {
  type ActionResult,
  type Transition,
  addDraftItem,
  advanceOrder,
  changeProductPrice,
  clearDraft,
  confirmDraft,
  removeDraftItem,
  setDraftItemQuantity,
  setDraftLabel,
  setProductAvailability,
} from './domain';
import { createInitialState } from './seed';
import type { Cents, DemoState, Order, OrderStatus } from './types';

/** Actions never throw: every outcome, failures included, comes back as an ActionResult. */
export interface DemoActions {
  changeProductPrice(productId: string, priceCents: Cents): ActionResult;
  setProductAvailability(productId: string, available: boolean): ActionResult;
  addDraftItem(productId: string): ActionResult;
  setDraftItemQuantity(productId: string, quantity: number): ActionResult;
  removeDraftItem(productId: string): ActionResult;
  setDraftLabel(label: string): ActionResult;
  clearDraft(): ActionResult;
  confirmDraft(): ActionResult<Order>;
  advanceOrder(orderId: string): ActionResult<OrderStatus>;
}

/** Module Federation delivers code; this adapter is the only bridge for data between modules. */
export interface DemoAdapter {
  /** The reference only changes when the state changes. */
  getState(): DemoState;
  subscribe(listener: () => void): () => void;
  readonly actions: DemoActions;
}

export interface RemoteModuleProps {
  adapter: DemoAdapter;
}

export interface RemoteModule {
  default: ComponentType<RemoteModuleProps>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface DemoAdapterOptions {
  storage?: StorageLike;
  storageKey?: string;
  now?: () => Date;
}

export interface DemoAdapterController extends DemoAdapter {
  reset(): void;
}

export const DEMO_STORAGE_KEY = 'mesa42.demo.state';
const SCHEMA_VERSION = 1;

interface PersistedEnvelope {
  version: number;
  state: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

const ORDER_STATUSES: readonly unknown[] = ['new', 'preparing', 'ready', 'delivered'];

export function isDemoState(value: unknown): value is DemoState {
  if (!isRecord(value)) return false;
  const { products, orders, draft, nextOrderNumber } = value;

  const productsOk =
    Array.isArray(products) &&
    products.every(
      (product) =>
        isRecord(product) &&
        typeof product.id === 'string' &&
        typeof product.name === 'string' &&
        typeof product.description === 'string' &&
        isCents(product.priceCents) &&
        typeof product.available === 'boolean',
    );

  const ordersOk =
    Array.isArray(orders) &&
    orders.every(
      (order) =>
        isRecord(order) &&
        typeof order.id === 'string' &&
        isQuantity(order.number) &&
        typeof order.label === 'string' &&
        ORDER_STATUSES.includes(order.status) &&
        isCents(order.totalCents) &&
        typeof order.createdAt === 'string' &&
        Array.isArray(order.items) &&
        order.items.every(
          (line) =>
            isRecord(line) &&
            typeof line.productId === 'string' &&
            typeof line.name === 'string' &&
            isCents(line.unitPriceCents) &&
            isQuantity(line.quantity),
        ),
    );

  const draftOk =
    isRecord(draft) &&
    typeof draft.label === 'string' &&
    Array.isArray(draft.items) &&
    draft.items.every(
      (line) => isRecord(line) && typeof line.productId === 'string' && isQuantity(line.quantity),
    );

  return productsOk && ordersOk && draftOk && isQuantity(nextOrderNumber);
}

function readPersisted(storage: StorageLike | undefined, key: string): DemoState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const envelope = JSON.parse(raw) as PersistedEnvelope;
    if (!isRecord(envelope) || envelope.version !== SCHEMA_VERSION) return null;
    return isDemoState(envelope.state) ? envelope.state : null;
  } catch {
    return null;
  }
}

export function createDemoAdapter(options: DemoAdapterOptions = {}): DemoAdapterController {
  const { storage, storageKey = DEMO_STORAGE_KEY, now = () => new Date() } = options;
  const listeners = new Set<() => void>();
  let state = readPersisted(storage, storageKey) ?? createInitialState();

  function notify() {
    for (const listener of [...listeners]) listener();
  }

  function persist() {
    if (!storage) return;
    try {
      const envelope: PersistedEnvelope = { version: SCHEMA_VERSION, state };
      storage.setItem(storageKey, JSON.stringify(envelope));
    } catch {
      // No space or no permission: the demo continues in memory.
    }
  }

  function apply<T>(transition: Transition<T>): ActionResult<T> {
    if (transition.state !== state) {
      state = transition.state;
      persist();
      notify();
    }
    return transition.result;
  }

  const actions: DemoActions = {
    changeProductPrice: (productId, priceCents) =>
      apply(changeProductPrice(state, productId, priceCents)),
    setProductAvailability: (productId, available) =>
      apply(setProductAvailability(state, productId, available)),
    addDraftItem: (productId) => apply(addDraftItem(state, productId)),
    setDraftItemQuantity: (productId, quantity) =>
      apply(setDraftItemQuantity(state, productId, quantity)),
    removeDraftItem: (productId) => apply(removeDraftItem(state, productId)),
    setDraftLabel: (label) => apply(setDraftLabel(state, label)),
    clearDraft: () => apply(clearDraft(state)),
    confirmDraft: () => apply(confirmDraft(state, now())),
    advanceOrder: (orderId) => apply(advanceOrder(state, orderId)),
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    actions,
    reset() {
      state = createInitialState();
      try {
        storage?.removeItem(storageKey);
      } catch {
        // Nothing to delete.
      }
      notify();
    },
  };
}

export function getBrowserStorage(): StorageLike | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
