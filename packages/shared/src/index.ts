export type {
  Cents,
  DemoState,
  Draft,
  DraftItem,
  Order,
  OrderItem,
  OrderStatus,
  Product,
} from './types';

export { formatUSD, formatDecimal, parseUSD, validatePriceInput, MAX_PRICE_CENTS } from './money';
export type { PriceValidation } from './money';

export { createInitialState } from './seed';

export {
  ADVANCE_LABEL,
  DEFAULT_ORDER_LABEL,
  MAX_ITEM_QUANTITY,
  MAX_LABEL_LENGTH,
  ORDER_FLOW,
  STATUS_LABEL,
  addDraftItem,
  advanceOrder,
  changeProductPrice,
  clearDraft,
  confirmDraft,
  countUnits,
  formatTime,
  groupOrdersByStatus,
  listAvailableProducts,
  nextStatus,
  orderTotal,
  removeDraftItem,
  setDraftItemQuantity,
  setDraftLabel,
  setProductAvailability,
  summarizeDraft,
  toLocalIso,
} from './domain';
export type { ActionResult, DraftLine, DraftSummary, FailureReason, Transition } from './domain';

export { DEMO_STORAGE_KEY, createDemoAdapter, getBrowserStorage, isDemoState } from './adapter';
export type {
  DemoActions,
  DemoAdapter,
  DemoAdapterController,
  DemoAdapterOptions,
  RemoteModule,
  RemoteModuleProps,
  StorageLike,
} from './adapter';

export { useDemoState } from './react';

export { cx } from './ui';
