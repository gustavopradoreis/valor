import { ADVANCE_LABEL, type Order, STATUS_LABEL, cx, formatTime, formatUSD } from '@mesa42/shared';
import { useEffect, useId, useRef } from 'react';
import styles from './OrderTicket.module.css';

interface OrderTicketProps {
  order: Order;
  expanded: boolean;
  highlighted: boolean;
  showStatus: boolean;
  onToggleDetails: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
}

function summarizeItems(order: Order): string {
  return order.items.map((line) => `${line.quantity}× ${line.name}`).join(', ');
}

export function OrderTicket({
  order,
  expanded,
  highlighted,
  showStatus,
  onToggleDetails,
  onAdvance,
}: OrderTicketProps) {
  const detailsId = useId();
  const ticketRef = useRef<HTMLElement>(null);
  const advanceLabel = ADVANCE_LABEL[order.status];

  useEffect(() => {
    if (highlighted) ticketRef.current?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  return (
    <article
      ref={ticketRef}
      className={cx(styles.ticket, highlighted && styles.highlighted)}
      aria-label={`Order ${order.number}`}
    >
      <div className={styles.summary}>
        <p className={styles.ident}>
          <span className={styles.number}>#{order.number}</span>
          <span className={styles.label}>{order.label}</span>
          <time className={styles.time} dateTime={order.createdAt}>
            {formatTime(order.createdAt)}
          </time>
        </p>

        <strong className={styles.total}>{formatUSD(order.totalCents)}</strong>

        <button
          type="button"
          className={styles.items}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => onToggleDetails(order.id)}
        >
          <span className="m42-visually-hidden">Items in order {order.number}: </span>
          <span className={styles.itemsText}>{summarizeItems(order)}</span>
          <span className={styles.chevron} aria-hidden="true" />
        </button>

        {(showStatus || advanceLabel) && (
          <div className={styles.footer}>
            {showStatus && (
              <span className={cx('m42-chip', styles.status)} data-tone={order.status}>
                {STATUS_LABEL[order.status]}
              </span>
            )}
            {advanceLabel && (
              <button
                type="button"
                className={cx('m42-button', styles.action)}
                data-size="small"
                aria-label={`${advanceLabel}, order ${order.number}`}
                onClick={() => onAdvance(order.id)}
              >
                {advanceLabel}
              </button>
            )}
          </div>
        )}
      </div>

      <ul id={detailsId} className={styles.breakdown} hidden={!expanded}>
        {order.items.map((line) => (
          <li key={line.productId} className={styles.line}>
            <span className={styles.lineName}>
              {line.quantity} × {line.name}
            </span>
            <span className={styles.leader} aria-hidden="true" />
            <span className={styles.unit}>{formatUSD(line.unitPriceCents)} each</span>
            <span className={styles.lineTotal}>
              {formatUSD(line.unitPriceCents * line.quantity)}
            </span>
          </li>
        ))}
      </ul>
    </article>
  );
}
