import type { Order } from '@mesa42/shared';
import type { ComponentType } from 'react';

export interface QueueProps {
  orders: readonly Order[];
  expandedIds: ReadonlySet<string>;
  highlightedOrderId: string | null;
  onToggleDetails: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
}

export interface QueueVariant {
  id: 'v1' | 'v2';
  description: string;
  Queue: ComponentType<QueueProps>;
}
