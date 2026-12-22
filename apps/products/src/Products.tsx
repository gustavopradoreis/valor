import {
  type DemoActions,
  type Product,
  type RemoteModuleProps,
  cx,
  formatDecimal,
  parseUSD,
  useDemoState,
  validatePriceInput,
} from '@mesa42/shared';
import { type FormEvent, useId, useRef, useState } from 'react';
import styles from './Products.module.css';

export default function Products({ adapter }: RemoteModuleProps) {
  const state = useDemoState(adapter);
  const titleId = useId();
  const pausedCount = state.products.filter((product) => !product.available).length;

  return (
    <section className={styles.module} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Products
        </h2>
        <p className={styles.summary}>
          {state.products.length} on the menu
          {pausedCount === 1 && ', 1 paused'}
          {pausedCount > 1 && `, ${pausedCount} paused`}
        </p>
      </header>

      <ul className={styles.list}>
        {state.products.map((product) => (
          <ProductRow key={product.id} product={product} actions={adapter.actions} />
        ))}
      </ul>
    </section>
  );
}

interface ProductRowProps {
  product: Product;
  actions: DemoActions;
}

function ProductRow({ product, actions }: ProductRowProps) {
  const inputId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState(() => formatDecimal(product.priceCents));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // When the stored price changes (on save or demo restore), the text goes back to that value.
  const [syncedPrice, setSyncedPrice] = useState(product.priceCents);
  if (syncedPrice !== product.priceCents) {
    setSyncedPrice(product.priceCents);
    setText(formatDecimal(product.priceCents));
    setError(null);
  }

  const hasChange = parseUSD(text) !== product.priceCents;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validatePriceInput(text);
    if (!validation.ok) {
      setError(validation.message);
      setSaved(false);
      inputRef.current?.focus();
      return;
    }
    const result = actions.changeProductPrice(product.id, validation.priceCents);
    if (!result.ok) {
      setError(result.message);
      setSaved(false);
      return;
    }
    setError(null);
    setSaved(true);
  }

  return (
    <li className={cx(styles.row, !product.available && styles.rowPaused)}>
      <div className={styles.info}>
        <h3 className={styles.name}>{product.name}</h3>
        <p className={styles.description}>{product.description}</p>
      </div>

      <span
        className={cx('m42-chip', styles.availability)}
        data-tone={product.available ? 'available' : 'paused'}
      >
        {product.available ? 'Available' : 'Paused'}
      </span>

      <form className={styles.price} onSubmit={handleSubmit} noValidate>
        <label htmlFor={inputId} className={styles.priceLabel}>
          Price
          <span className="m42-visually-hidden"> of {product.name}</span>
        </label>
        <span className={cx(styles.priceField, error && styles.priceFieldInvalid)}>
          <span aria-hidden="true">$</span>
          <input
            ref={inputRef}
            id={inputId}
            className={styles.priceInput}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            value={text}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
              setSaved(false);
            }}
          />
        </span>
        <button
          type="submit"
          className="m42-button"
          data-variant="primary"
          data-size="small"
          disabled={!hasChange}
        >
          Save
          <span className="m42-visually-hidden"> price of {product.name}</span>
        </button>
      </form>

      <button
        type="button"
        className={cx('m42-button', styles.toggle)}
        data-size="small"
        onClick={() => actions.setProductAvailability(product.id, !product.available)}
      >
        {product.available ? 'Pause' : 'Resume'}
        <span className="m42-visually-hidden"> {product.name}</span>
      </button>

      {error && (
        <p id={errorId} className={cx(styles.feedback, styles.feedbackError)} role="alert">
          {error}
        </p>
      )}
      {saved && !error && (
        <p className={styles.feedback} role="status">
          Price updated. Orders already confirmed keep the previous price.
        </p>
      )}
    </li>
  );
}
