// Theme first, so that component CSS can override it.
import '@mesa42/shared/theme.css';
import { createDemoAdapter, getBrowserStorage } from '@mesa42/shared';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

// The single adapter instance, passed by props to both remotes: a change made in Products
// reaches Orders through it.
const adapter = createDemoAdapter({ storage: getBrowserStorage() });

const container = document.getElementById('root');
if (!container) throw new Error('Element #root not found.');

createRoot(container).render(
  <StrictMode>
    <App adapter={adapter} />
  </StrictMode>,
);
