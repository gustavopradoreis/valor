import { OrderTicket } from '../OrderTicket';
import type { QueueProps, QueueVariant } from '../types';
import styles from './QueueList.module.css';

function QueueList({
  orders,
  expandedIds,
  highlightedOrderId,
  onToggleDetails,
  onAdvance,
}: QueueProps) {
  return (
    <ol className={styles.list} aria-label="Orders by arrival time">
      {orders.map((order) => (
        <li key={order.id}>
          <OrderTicket
            order={order}
            expanded={expandedIds.has(order.id)}
            highlighted={order.id === highlightedOrderId}
            showStatus
            onToggleDetails={onToggleDetails}
            onAdvance={onAdvance}
          />
        </li>
      ))}
    </ol>
  );
}

export const queueVariant: QueueVariant = {
  id: 'v1',
  description: 'queue as a list',
  Queue: QueueList,
};
