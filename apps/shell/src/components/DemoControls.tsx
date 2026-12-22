import { useId } from 'react';
import { useRemoteRecord } from '../federation/RemoteSlot';
import styles from './DemoControls.module.css';

interface DemoControlsProps {
  simulatingFailure: boolean;
  onSimulateFailure: () => void;
  onRestoreProducts: () => void;
}

export function DemoControls({
  simulatingFailure,
  onSimulateFailure,
  onRestoreProducts,
}: DemoControlsProps) {
  const titleId = useId();
  const { entryUrl } = useRemoteRecord('products');
  const productsHost = entryUrl ? new URL(entryUrl).host : 'the Products server';

  return (
    <section className={styles.controls} aria-label="Demo controls">
      <div className={styles.group} role="group" aria-labelledby={titleId}>
        <button
          type="button"
          className="m42-button"
          data-variant={simulatingFailure ? 'primary' : undefined}
          onClick={simulatingFailure ? onRestoreProducts : onSimulateFailure}
        >
          {simulatingFailure ? 'Restore Products' : 'Simulate Products failure'}
        </button>
        <p className={styles.text}>
          <strong id={titleId} className={styles.title}>
            Isolate a Products failure
          </strong>
          <span role="status">
            {simulatingFailure
              ? 'Simulation on. The shell asked for a manifest that does not exist, so Products did not load. Orders keeps working.'
              : `The shell asks ${productsHost} for a manifest that does not exist. Only the Products area fails.`}
          </span>
        </p>
      </div>
    </section>
  );
}
