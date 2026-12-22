// The theme goes in first: component CSS comes after it and can adjust it.
import '@mesa42/shared/theme.css';
import { createDemoAdapter } from '@mesa42/shared';
import { queueVariant } from '@orders/queue';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Orders from './Orders';

const adapter = createDemoAdapter();

const container = document.getElementById('root');
if (!container) throw new Error('Element #root not found.');

createRoot(container).render(
  <StrictMode>
    <div className="m42-standalone">
      <header className="m42-standalone-header">
        <h1>Orders {queueVariant.id} in standalone mode</h1>
        <p>
          Mesa 42 demo. This page runs the remote on its own, with its own in-memory copy of the
          fictional data. Nothing here is shared with the shell.
        </p>
      </header>
      <main>
        <Orders adapter={adapter} />
      </main>
    </div>
  </StrictMode>,
);
