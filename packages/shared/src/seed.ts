import type { DemoState, Order, OrderItem, OrderStatus, Product } from './types';

const PRODUCTS: readonly Product[] = [
  {
    id: 'house-burger',
    name: 'House Burger',
    description: 'Toasted bun, grilled beef, cheese and house sauce',
    priceCents: 3200,
    available: true,
  },
  {
    id: 'fries',
    name: 'Fries',
    description: 'Side of fries with salt and herbs',
    priceCents: 1450,
    available: true,
  },
  {
    id: 'crispy-chicken',
    name: 'Crispy Chicken',
    description: 'Breaded chicken sandwich with salad',
    priceCents: 2900,
    available: true,
  },
  {
    id: 'garden-salad',
    name: 'Garden Salad',
    description: 'Greens, tomato, grains and lemon dressing',
    priceCents: 2400,
    available: true,
  },
  {
    id: 'lemonade',
    name: 'Lemonade',
    description: '16 oz glass, made to order',
    priceCents: 950,
    available: true,
  },
  {
    id: 'flan',
    name: 'Flan',
    description: 'Slice of milk flan with caramel sauce',
    priceCents: 1200,
    available: true,
  },
];

function item(productId: string, quantity: number): OrderItem {
  const product = PRODUCTS.find((candidate) => candidate.id === productId);
  if (!product) throw new Error(`Unknown product in the initial data: ${productId}`);
  return { productId, name: product.name, unitPriceCents: product.priceCents, quantity };
}

function order(
  number: number,
  label: string,
  status: OrderStatus,
  time: string,
  items: OrderItem[],
): Order {
  return {
    id: `order-${number}`,
    number,
    label,
    status,
    items,
    totalCents: items.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0),
    createdAt: `2026-03-14T${time}:00`,
  };
}

/** Each call returns new objects: the shell and each standalone remote get independent copies. */
export function createInitialState(): DemoState {
  return {
    products: PRODUCTS.map((product) => ({ ...product })),
    orders: [
      order(1041, 'Table 3', 'delivered', '12:04', [item('garden-salad', 1), item('lemonade', 1)]),
      order(1042, 'Table 7', 'preparing', '12:11', [item('house-burger', 2), item('fries', 1)]),
      order(1043, 'Counter', 'ready', '12:15', [item('crispy-chicken', 1), item('fries', 1)]),
      order(1044, 'Pickup', 'new', '12:19', [item('house-burger', 1), item('lemonade', 2)]),
      order(1045, 'Table 2', 'new', '12:22', [item('flan', 2)]),
    ],
    draft: { label: '', items: [] },
    nextOrderNumber: 1046,
  };
}
