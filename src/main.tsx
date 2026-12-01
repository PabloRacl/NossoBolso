import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { registerServiceWorker } from './servicos/serviceWorkerRegistration';
import { isSupabaseConfigured, supabaseUrl } from './servicos/supabase';
import { logger } from './utilidades/logger';

// Captura global de exceções não tratadas e inicialização do console estruturado
if (typeof window !== 'undefined') {
  const supabaseHost = (() => {
    if (!supabaseUrl) return undefined;
    try {
      return new URL(supabaseUrl).hostname;
    } catch {
      return supabaseUrl;
    }
  })();

  logger.printBootBanner({
    version: '2.0.0',
    supabaseConfigured: isSupabaseConfigured,
    supabaseHost,
    origin: window.location.origin,
  });

  window.addEventListener('error', (event) => {
    logger.error('App', 'Exceção de runtime não tratada.', event.error || event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    logger.error('App', 'Promise rejeitada sem tratamento.', event.reason);
  });

  // Captura global persistente do evento nativo de instalação PWA
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as unknown as { deferredPrompt?: Event }).deferredPrompt = e;
    window.dispatchEvent(new CustomEvent('nossobolso:pwa-installable'));
    logger.info('PWA', 'Prompt nativo de instalação capturado.');
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Ativa o Service Worker para cache offline e comportamento PWA
registerServiceWorker();
