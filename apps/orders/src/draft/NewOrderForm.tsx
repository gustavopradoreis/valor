import {
  type ActionResult,
  DEFAULT_ORDER_LABEL,
  type DemoAdapter,
  type DemoState,
  type DraftLine,
  MAX_ITEM_QUANTITY,
  MAX_LABEL_LENGTH,
  type Order,
  cx,
  formatUSD,
  listAvailableProducts,
  summarizeDraft,
} from '@mesa42/shared';
import { type FormEvent, useId, useState } from 'react';
import styles from './NewOrderForm.module.css';

interface Notice {
  tone: 'success' | 'error';
  text: string;
}

interface NewOrderFormProps {
  adapter: DemoAdapter;
  state: DemoState;
  onConfirmed: (order: Order) => void;
}

function useChangeCount(value: number): number {
  const [seen, setSeen] = useState({ value, count: 0 });
  if (seen.value !== value) setSeen({ value, count: seen.count + 1 });
  return seen.count;
}

function unavailableWarning(names: string[]): string {
  return names.length === 1
    ? `${names[0]} is now unavailable. Remove the item to confirm the order.`
    : `${names.join(', ')} are now unavailable. Remove the items to confirm the order.`;
}

export function NewOrderForm({ adapter, state, onConfirmed }: NewOrderFormProps) {
  const { actions } = adapter;
  const summary = summarizeDraft(state);
  const available = listAvailableProducts(state);
  const [notice, setNotice] = useState<Notice | null>(null);
  const totalChanges = useChangeCount(summary.totalCents);

  const titleId = useId();
  const labelId = useId();
  const optionsId = useId();
  const blockedId = useId();

  const isEmpty = summary.lines.length === 0;
  const isBlocked = summary.blockedBy === 'unavailable-items';

  function report(result: ActionResult<unknown>) {
    setNotice(result.ok ? null : { tone: 'error', text: result.message });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = actions.confirmDraft();
    if (!result.ok) {
      setNotice({ tone: 'error', text: result.message });
      return;
    }
    const order = result.value;
    setNotice({
      tone: 'success',
      text: `Order #${order.number} confirmed. Recorded total: ${formatUSD(order.totalCents)}.`,
    });
    onConfirmed(order);
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.draft} aria-labelledby={titleId} onSubmit={handleSubmit}>
        <h3 id={titleId} className={styles.title}>
          New order
        </h3>

        <div className={styles.field}>
          <label htmlFor={labelId} className={styles.fieldLabel}>
            Label
          </label>
          <input
            id={labelId}
            className={cx('m42-input', styles.fieldInput)}
            type="text"
            value={summary.label}
            maxLength={MAX_LABEL_LENGTH}
            placeholder={DEFAULT_ORDER_LABEL}
            autoComplete="off"
            onChange={(event) => actions.setDraftLabel(event.target.value)}
          />
        </div>

        <div className={styles.section} role="group" aria-labelledby={optionsId}>
          <p id={optionsId} className={styles.sectionTitle}>
            Add product
          </p>
          {available.length === 0 ? (
            <p className={styles.hint}>All products are paused right now.</p>
          ) : (
            <ul className={styles.options}>
              {available.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    className={styles.option}
                    onClick={() => report(actions.addDraftItem(product.id))}
                  >
                    <span className="m42-visually-hidden">Add </span>
                    <span className={styles.optionName}>{product.name}</span>
                    <span className={styles.optionPrice}>{formatUSD(product.priceCents)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.section} role="group" aria-label="New order items">
          {isEmpty ? (
            <p className={styles.hint}>Choose a product to start the order.</p>
          ) : (
            <ul className={styles.lines}>
              {summary.lines.map((line) => (
                <DraftLineRow key={line.productId} line={line} adapter={adapter} report={report} />
              ))}
            </ul>
          )}
        </div>

        {isBlocked && (
          <p id={blockedId} className={styles.blocked} role="alert">
            {unavailableWarning(summary.unavailableLines.map((line) => line.name))}
          </p>
        )}

        <p className={styles.total}>
          <span className={styles.totalLabel}>Total</span>
          <output className={styles.totalValue} aria-label="New order total">
            <span key={totalChanges} className={cx(totalChanges > 0 && styles.changed)}>
              {formatUSD(summary.totalCents)}
            </span>
          </output>
        </p>

        <div className={styles.actions}>
          <button
            type="submit"
            className={cx('m42-button', styles.confirm)}
            data-variant="primary"
            disabled={!summary.canConfirm}
            aria-describedby={isBlocked ? blockedId : undefined}
          >
            Confirm order
          </button>
          <button
            type="button"
            className="m42-button"
            data-variant="quiet"
            disabled={isEmpty && summary.label === ''}
            onClick={() => report(actions.clearDraft())}
          >
            Clear
          </button>
        </div>

        {notice && (
          <p
            className={cx(styles.notice, notice.tone === 'error' && styles.noticeError)}
            role={notice.tone === 'error' ? 'alert' : 'status'}
          >
            {notice.text}
          </p>
        )}
      </form>
    </div>
  );
}

interface DraftLineRowProps {
  line: DraftLine;
  adapter: DemoAdapter;
  report: (result: ActionResult<unknown>) => void;
}

function DraftLineRow({ line, adapter, report }: DraftLineRowProps) {
  const { actions } = adapter;

  return (
    <li className={cx(styles.line, !line.available && styles.lineUnavailable)}>
      <p className={styles.lineHead}>
        <span className={styles.lineName}>
          {!line.available && `${line.quantity} × `}
          {line.name}
        </span>
        <span className={styles.leader} aria-hidden="true" />
        <span className={styles.lineTotal}>{formatUSD(line.lineTotalCents)}</span>
      </p>

      {line.available ? (
        <div className={styles.lineControls}>
          <div className={styles.stepper} role="group" aria-label={`Quantity of ${line.name}`}>
            <button
              type="button"
              className={styles.step}
              aria-label={`Decrease ${line.name}`}
              onClick={() =>
                report(actions.setDraftItemQuantity(line.productId, line.quantity - 1))
              }
            >
              −
            </button>
            <span className={styles.quantity}>{line.quantity}</span>
            <button
              type="button"
              className={styles.step}
              aria-label={`Increase ${line.name}`}
              disabled={line.quantity >= MAX_ITEM_QUANTITY}
              onClick={() =>
                report(actions.setDraftItemQuantity(line.productId, line.quantity + 1))
              }
            >
              +
            </button>
          </div>
          <span className={styles.unit}>{formatUSD(line.unitPriceCents)} each</span>
          <button
            type="button"
            className={cx('m42-button', styles.remove)}
            data-variant="quiet"
            data-size="small"
            onClick={() => report(actions.removeDraftItem(line.productId))}
          >
            Remove
            <span className="m42-visually-hidden"> {line.name}</span>
          </button>
        </div>
      ) : (
        <div className={styles.lineControls}>
          <span className="m42-chip" data-tone="paused">
            Unavailable
          </span>
          <button
            type="button"
            className={cx('m42-button', styles.remove)}
            data-variant="primary"
            data-size="small"
            onClick={() => report(actions.removeDraftItem(line.productId))}
          >
            Remove
            <span className="m42-visually-hidden"> {line.name}</span>
          </button>
        </div>
      )}
    </li>
  );
}
