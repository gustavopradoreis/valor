import { type Order, type RemoteModuleProps, useDemoState } from '@mesa42/shared';
import { queueVariant } from '@orders/queue';
import { useCallback, useEffect, useId, useState } from 'react';
import styles from './Orders.module.css';
import { NewOrderForm } from './draft/NewOrderForm';

const HIGHLIGHT_MS = 4000;

/** Exposed as `./Orders`: takes the adapter through props and never mounts a React root. */
export default function Orders({ adapter }: RemoteModuleProps) {
  const state = useDemoState(adapter);
  const { Queue } = queueVariant;
  const titleId = useId();
  const queueTitleId = useId();

  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        adapter
          .getState()
          .orders.filter((order) => order.status === 'preparing')
          .map((order) => order.id),
      ),
  );
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedOrderId) return;
    const timer = setTimeout(() => setHighlightedOrderId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedOrderId]);

  const toggleDetails = useCallback((orderId: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (!next.delete(orderId)) next.add(orderId);
      return next;
    });
  }, []);

  const advance = useCallback(
    (orderId: string) => {
      adapter.actions.advanceOrder(orderId);
    },
    [adapter],
  );

  const handleConfirmed = useCallback((order: Order) => {
    setHighlightedOrderId(order.id);
    setExpandedIds((current) => new Set(current).add(order.id));
  }, []);

  return (
    <section className={styles.module} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Orders
        </h2>
        <p className={styles.variant}>
          <strong>Orders {queueVariant.id}</strong> {queueVariant.description}
        </p>
      </header>

      <div className={styles.body}>
        <section aria-labelledby={queueTitleId}>
          <header className={styles.queueHeader}>
            <h3 id={queueTitleId} className={styles.queueTitle}>
              Queue
            </h3>
            <p className={styles.count}>{state.orders.length} orders</p>
          </header>
          <Queue
            orders={state.orders}
            expandedIds={expandedIds}
            highlightedOrderId={highlightedOrderId}
            onToggleDetails={toggleDetails}
            onAdvance={advance}
          />
        </section>

        <NewOrderForm adapter={adapter} state={state} onConfirmed={handleConfirmed} />
      </div>
    </section>
  );
}
