import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createVehicleApi } from './services';
import { VehicleProvider } from './state/VehicleProvider';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';

const api = createVehicleApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <VehicleProvider api={api}>
      <App />
    </VehicleProvider>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      /* PWA features are optional; the app works without them */
    });
  });
}
