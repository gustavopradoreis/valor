/** All monetary values are integers in cents. */
export type Cents = number;

export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: Cents;
  available: boolean;
}

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'delivered';

/** Name and price are recorded at confirmation: later menu changes do not affect the order. */
export interface OrderItem {
  productId: string;
  name: string;
  unitPriceCents: Cents;
  quantity: number;
}

export interface Order {
  id: string;
  number: number;
  label: string;
  status: OrderStatus;
  items: OrderItem[];
  totalCents: Cents;
  /** Local date and time in ISO format, without a time zone. */
  createdAt: string;
}

/** The draft stores only product and quantity, so totals follow the current prices. */
export interface DraftItem {
  productId: string;
  quantity: number;
}

export interface Draft {
  label: string;
  items: DraftItem[];
}

export interface DemoState {
  products: Product[];
  orders: Order[];
  draft: Draft;
  nextOrderNumber: number;
}
