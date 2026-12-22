import { type DemoAdapterController, cx } from '@mesa42/shared';
import { useEffect, useId, useRef, useState } from 'react';
import styles from './App.module.css';
import { ArchitecturePanel } from './components/ArchitecturePanel';
import { DemoControls } from './components/DemoControls';
import { RemoteArea } from './components/RemoteArea';
import { remoteLoader } from './federation/loader';
import type { RemoteId } from './federation/remotes';

interface AppProps {
  adapter: DemoAdapterController;
}

export function App({ adapter }: AppProps) {
  const [productsOpen, setProductsOpen] = useState(false);
  const [architecture, setArchitecture] = useState(false);
  const [simulatingFailure, setSimulatingFailure] = useState(false);

  const productsRemoteId: RemoteId = simulatingFailure ? 'products-simulated-failure' : 'products';
  const productsAreaId = useId();
  const productsAreaRef = useRef<HTMLDivElement>(null);

  // On narrow screens Products opens below Orders: scroll to it.
  useEffect(() => {
    if (!productsOpen) return;
    const area = productsAreaRef.current;
    if (area && area.getBoundingClientRect().top > window.innerHeight * 0.8) {
      area.scrollIntoView({ block: 'start' });
    }
  }, [productsOpen]);

  function toggleProducts() {
    // Opening again after a failure is a new attempt.
    if (!productsOpen) remoteLoader.retry(productsRemoteId);
    setProductsOpen(!productsOpen);
  }

  function simulateProductsFailure() {
    remoteLoader.retry('products-simulated-failure');
    setSimulatingFailure(true);
    setProductsOpen(true);
  }

  function restoreProducts() {
    // If Products had loaded it is still in memory and nothing is requested.
    remoteLoader.retry('products');
    setSimulatingFailure(false);
    setProductsOpen(true);
  }

  function resetDemo() {
    adapter.reset();
    // Also drops what the federation runtime cached: no Products, no failures.
    window.location.reload();
  }

  return (
    <div className={styles.page}>
      <div className={cx(styles.frame, architecture && styles.frameOutlined)}>
        {architecture && (
          <p className={styles.frameTag}>
            <strong>Shell</strong> host at {window.location.host}
          </p>
        )}

        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.plaque} aria-hidden="true">
              42
            </span>
            <div className={styles.brandText}>
              <h1 className={styles.name}>Mesa 42 · Downtown</h1>
              <p className={styles.demoNote}>Demo with fictional data</p>
            </div>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className="m42-button"
              data-variant={productsOpen ? 'primary' : undefined}
              aria-expanded={productsOpen}
              aria-controls={productsOpen ? productsAreaId : undefined}
              onClick={toggleProducts}
            >
              {productsOpen ? 'Close products' : 'Open products'}
            </button>
            <button
              type="button"
              className="m42-button"
              aria-pressed={architecture}
              onClick={() => setArchitecture((active) => !active)}
            >
              View architecture
            </button>
            <button
              type="button"
              className="m42-button"
              data-variant="quiet"
              onClick={resetDemo}
            >
              Reset demo
            </button>
          </div>
        </header>

        <div className={styles.content}>
          <DemoControls
            simulatingFailure={simulatingFailure}
            onSimulateFailure={simulateProductsFailure}
            onRestoreProducts={restoreProducts}
          />

          {architecture && (
            <ArchitecturePanel productsRemoteId={productsRemoteId} productsOpen={productsOpen} />
          )}

          <main className={cx(styles.main, productsOpen && styles.mainWithProducts)}>
            {/* Orders keeps its position in the tree: toggling Products never remounts it. */}
            <RemoteArea
              area="orders"
              remoteId="orders"
              adapter={adapter}
              architecture={architecture}
            />

            {productsOpen && (
              <RemoteArea
                ref={productsAreaRef}
                id={productsAreaId}
                area="products"
                remoteId={productsRemoteId}
                adapter={adapter}
                architecture={architecture}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
