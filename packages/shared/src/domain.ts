import { MAX_PRICE_CENTS, formatUSD } from './money';
import type { Cents, DemoState, Draft, Order, OrderItem, OrderStatus, Product } from './types';

export const ORDER_FLOW: readonly OrderStatus[] = ['new', 'preparing', 'ready', 'delivered'];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  delivered: 'Delivered',
};

export const ADVANCE_LABEL: Record<OrderStatus, string | null> = {
  new: 'Start preparing',
  preparing: 'Mark as ready',
  ready: 'Mark as delivered',
  delivered: null,
};

export const DEFAULT_ORDER_LABEL = 'Counter';
export const MAX_ITEM_QUANTITY = 20;
export const MAX_LABEL_LENGTH = 24;

export type FailureReason =
  | 'product-not-found'
  | 'invalid-price'
  | 'product-unavailable'
  | 'item-not-in-draft'
  | 'quantity-limit'
  | 'empty-draft'
  | 'unavailable-items'
  | 'order-not-found'
  | 'order-already-delivered';

export type ActionResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; reason: FailureReason; message: string };

export interface Transition<T = undefined> {
  state: DemoState;
  result: ActionResult<T>;
}

function done(state: DemoState): Transition {
  return { state, result: { ok: true, value: undefined } };
}

function rejected<T = undefined>(
  state: DemoState,
  reason: FailureReason,
  message: string,
): Transition<T> {
  return { state, result: { ok: false, reason, message } };
}

function findProduct(state: DemoState, productId: string): Product | undefined {
  return state.products.find((product) => product.id === productId);
}

export function nextStatus(status: OrderStatus): OrderStatus | null {
  return ORDER_FLOW[ORDER_FLOW.indexOf(status) + 1] ?? null;
}

export function orderTotal(items: readonly OrderItem[]): Cents {
  return items.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
}

export function countUnits(items: ReadonlyArray<{ quantity: number }>): number {
  return items.reduce((sum, line) => sum + line.quantity, 0);
}

export function formatTime(localIso: string): string {
  return localIso.slice(11, 16);
}

export function toLocalIso(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function changeProductPrice(
  state: DemoState,
  productId: string,
  priceCents: Cents,
): Transition {
  const product = findProduct(state, productId);
  if (!product) return rejected(state, 'product-not-found', 'Product not found.');
  if (priceCents > MAX_PRICE_CENTS) {
    return rejected(state, 'invalid-price', `The maximum price is ${formatUSD(MAX_PRICE_CENTS)}.`);
  }
  if (!Number.isInteger(priceCents) || priceCents <= 0) {
    return rejected(state, 'invalid-price', 'The price must be greater than zero.');
  }
  if (product.priceCents === priceCents) return done(state);

  return done({
    ...state,
    products: state.products.map((candidate) =>
      candidate.id === productId ? { ...candidate, priceCents } : candidate,
    ),
  });
}

export function setProductAvailability(
  state: DemoState,
  productId: string,
  available: boolean,
): Transition {
  const product = findProduct(state, productId);
  if (!product) return rejected(state, 'product-not-found', 'Product not found.');
  if (product.available === available) return done(state);

  return done({
    ...state,
    products: state.products.map((candidate) =>
      candidate.id === productId ? { ...candidate, available } : candidate,
    ),
  });
}

function withDraft(state: DemoState, draft: Draft): DemoState {
  return { ...state, draft };
}

export function addDraftItem(state: DemoState, productId: string): Transition {
  const product = findProduct(state, productId);
  if (!product) return rejected(state, 'product-not-found', 'Product not found.');
  if (!product.available) {
    return rejected(
      state,
      'product-unavailable',
      `${product.name} is paused and cannot be added to new orders.`,
    );
  }

  const existing = state.draft.items.find((line) => line.productId === productId);
  if (!existing) {
    return done(
      withDraft(state, {
        ...state.draft,
        items: [...state.draft.items, { productId, quantity: 1 }],
      }),
    );
  }
  if (existing.quantity >= MAX_ITEM_QUANTITY) {
    return rejected(state, 'quantity-limit', `The limit is ${MAX_ITEM_QUANTITY} units per item.`);
  }
  return done(
    withDraft(state, {
      ...state.draft,
      items: state.draft.items.map((line) =>
        line.productId === productId ? { ...line, quantity: line.quantity + 1 } : line,
      ),
    }),
  );
}

export function setDraftItemQuantity(
  state: DemoState,
  productId: string,
  quantity: number,
): Transition {
  const existing = state.draft.items.find((line) => line.productId === productId);
  if (!existing) return rejected(state, 'item-not-in-draft', 'This item is not in the draft.');
  if (!Number.isInteger(quantity)) {
    return rejected(state, 'quantity-limit', 'Enter a whole number for the quantity.');
  }
  if (quantity <= 0) return removeDraftItem(state, productId);
  if (quantity > MAX_ITEM_QUANTITY) {
    return rejected(state, 'quantity-limit', `The limit is ${MAX_ITEM_QUANTITY} units per item.`);
  }
  if (quantity === existing.quantity) return done(state);

  const product = findProduct(state, productId);
  if (quantity > existing.quantity && !product?.available) {
    return rejected(
      state,
      'product-unavailable',
      `${product?.name ?? 'The product'} is paused. Remove the item to continue.`,
    );
  }

  return done(
    withDraft(state, {
      ...state.draft,
      items: state.draft.items.map((line) =>
        line.productId === productId ? { ...line, quantity } : line,
      ),
    }),
  );
}

export function removeDraftItem(state: DemoState, productId: string): Transition {
  if (!state.draft.items.some((line) => line.productId === productId)) return done(state);
  return done(
    withDraft(state, {
      ...state.draft,
      items: state.draft.items.filter((line) => line.productId !== productId),
    }),
  );
}

export function setDraftLabel(state: DemoState, label: string): Transition {
  const next = label.slice(0, MAX_LABEL_LENGTH);
  if (next === state.draft.label) return done(state);
  return done(withDraft(state, { ...state.draft, label: next }));
}

export function clearDraft(state: DemoState): Transition {
  if (state.draft.items.length === 0 && state.draft.label === '') return done(state);
  return done(withDraft(state, { label: '', items: [] }));
}

export interface DraftLine {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: Cents;
  lineTotalCents: Cents;
  available: boolean;
}

export interface DraftSummary {
  label: string;
  lines: DraftLine[];
  unitCount: number;
  totalCents: Cents;
  unavailableLines: DraftLine[];
  canConfirm: boolean;
  blockedBy: 'empty-draft' | 'unavailable-items' | null;
}

export function summarizeDraft(state: DemoState): DraftSummary {
  const lines = state.draft.items.map<DraftLine>((line) => {
    const product = findProduct(state, line.productId);
    const unitPriceCents = product?.priceCents ?? 0;
    return {
      productId: line.productId,
      name: product?.name ?? 'Product removed from the menu',
      quantity: line.quantity,
      unitPriceCents,
      lineTotalCents: unitPriceCents * line.quantity,
      available: product?.available ?? false,
    };
  });
  const unavailableLines = lines.filter((line) => !line.available);
  const blockedBy =
    lines.length === 0 ? 'empty-draft' : unavailableLines.length > 0 ? 'unavailable-items' : null;

  return {
    label: state.draft.label,
    lines,
    unitCount: countUnits(lines),
    totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
    unavailableLines,
    canConfirm: blockedBy === null,
    blockedBy,
  };
}

export function listAvailableProducts(state: DemoState): Product[] {
  return state.products.filter((product) => product.available);
}

export function confirmDraft(state: DemoState, now: Date): Transition<Order> {
  const summary = summarizeDraft(state);
  if (summary.blockedBy === 'empty-draft') {
    return rejected(state, 'empty-draft', 'Add at least one item to the order.');
  }
  if (summary.blockedBy === 'unavailable-items') {
    const names = summary.unavailableLines.map((line) => line.name).join(', ');
    return rejected(
      state,
      'unavailable-items',
      `Remove the unavailable items before confirming: ${names}.`,
    );
  }

  const items = summary.lines.map<OrderItem>((line) => ({
    productId: line.productId,
    name: line.name,
    unitPriceCents: line.unitPriceCents,
    quantity: line.quantity,
  }));
  const number = state.nextOrderNumber;
  const order: Order = {
    id: `order-${number}`,
    number,
    label: state.draft.label.trim() || DEFAULT_ORDER_LABEL,
    status: 'new',
    items,
    totalCents: orderTotal(items),
    createdAt: toLocalIso(now),
  };

  return {
    state: {
      ...state,
      orders: [...state.orders, order],
      draft: { label: '', items: [] },
      nextOrderNumber: number + 1,
    },
    result: { ok: true, value: order },
  };
}

export function advanceOrder(state: DemoState, orderId: string): Transition<OrderStatus> {
  const order = state.orders.find((candidate) => candidate.id === orderId);
  if (!order) return rejected(state, 'order-not-found', 'Order not found.');

  const status = nextStatus(order.status);
  if (!status) {
    return rejected(state, 'order-already-delivered', 'This order has already been delivered.');
  }

  return {
    state: {
      ...state,
      orders: state.orders.map((candidate) =>
        candidate.id === orderId ? { ...candidate, status } : candidate,
      ),
    },
    result: { ok: true, value: status },
  };
}

export function groupOrdersByStatus(orders: readonly Order[]): Record<OrderStatus, Order[]> {
  const groups: Record<OrderStatus, Order[]> = { new: [], preparing: [], ready: [], delivered: [] };
  for (const order of orders) groups[order.status].push(order);
  return groups;
}
