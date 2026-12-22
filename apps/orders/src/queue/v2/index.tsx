import { ORDER_FLOW, STATUS_LABEL, groupOrdersByStatus } from '@mesa42/shared';
import { useId } from 'react';
import { OrderTicket } from '../OrderTicket';
import type { QueueProps, QueueVariant } from '../types';
import styles from './QueueByStage.module.css';

function QueueByStage({
  orders,
  expandedIds,
  highlightedOrderId,
  onToggleDetails,
  onAdvance,
}: QueueProps) {
  const baseId = useId();
  const groups = groupOrdersByStatus(orders);

  return (
    <div className={styles.board}>
      <div className={styles.stages}>
        {ORDER_FLOW.map((status) => {
          const stageOrders = groups[status];
          const titleId = `${baseId}-${status}`;

          return (
            <section key={status} className={styles.stage} aria-labelledby={titleId}>
              <header className={styles.stageHeader}>
                <h4 id={titleId} className="m42-chip" data-tone={status}>
                  {STATUS_LABEL[status]}
                </h4>
                <span className={styles.count}>
                  {stageOrders.length === 1 ? '1 order' : `${stageOrders.length} orders`}
                </span>
              </header>

              {stageOrders.length === 0 ? (
                <p className={styles.empty}>No orders in this stage.</p>
              ) : (
                <ol className={styles.stageList}>
                  {stageOrders.map((order) => (
                    <li key={order.id}>
                      <OrderTicket
                        order={order}
                        expanded={expandedIds.has(order.id)}
                        highlighted={order.id === highlightedOrderId}
                        showStatus={false}
                        onToggleDetails={onToggleDetails}
                        onAdvance={onAdvance}
                      />
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export const queueVariant: QueueVariant = {
  id: 'v2',
  description: 'queue by stage',
  Queue: QueueByStage,
};
