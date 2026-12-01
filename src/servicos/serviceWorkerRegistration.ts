/**
 * serviceWorkerRegistration.ts
 * Gerenciador de registro e ciclo de vida do Service Worker no NossoBolso.
 */

import { logger } from '../utilidades/logger';

interface ServiceWorkerConfig {
  onSuccess?: (registration: ServiceWorkerRegistration) => void;
  onUpdate?: (registration: ServiceWorkerRegistration) => void;
}

let refreshing = false;

function hasActiveOAuthCallbackInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const search = new URLSearchParams(window.location.search);
  const hash = window.location.hash || '';
  return (
    search.has('code') ||
    search.has('error') ||
    /(access_token=|refresh_token=|error=)/.test(hash)
  );
}

export function applyUpdate(registration: ServiceWorkerRegistration): void {
  if (registration.waiting) {
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
}

export function registerServiceWorker(config?: ServiceWorkerConfig): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  // Recarrega a página de forma fluida quando o novo Service Worker assume o controle,
  // evitando interromper a troca de token durante um callback OAuth ativo
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing && !hasActiveOAuthCallbackInUrl()) {
      refreshing = true;
      logger.info('PWA', 'Nova versão assumiu o controle. Recarregando aplicação...');
      window.location.reload();
    }
  });

  window.addEventListener('load', () => {
    const swUrl = '/sw.js';

    navigator.serviceWorker
      .register(swUrl)
      .then((registration) => {
        // Se já existe um worker em waiting ao carregar
        if (registration.waiting && navigator.serviceWorker.controller) {
          if (config?.onUpdate) {
            config.onUpdate(registration);
          }
          window.dispatchEvent(
            new CustomEvent('nossobolso:update-available', { detail: { registration } })
          );
        }

        registration.onupdatefound = () => {
          const installingWorker = registration.installing;
          if (installingWorker == null) {
            return;
          }

          installingWorker.onstatechange = () => {
            if (installingWorker.state === 'installed') {
              if (navigator.serviceWorker.controller) {
                // Novo conteúdo disponível
                if (config?.onUpdate) {
                  config.onUpdate(registration);
                }
                window.dispatchEvent(
                  new CustomEvent('nossobolso:update-available', { detail: { registration } })
                );
              } else {
                // Conteúdo armazenado em cache para uso offline
                if (config?.onSuccess) {
                  config.onSuccess(registration);
                }
              }
            }
          };
        };
      })
      .catch((error: unknown) => {
        logger.warn('PWA', 'Falha no registro do Service Worker.', error);
      });
  });
}

export function unregisterServiceWorker(): void {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((registration) => {
        registration.unregister().catch((error: unknown) => {
          logger.warn('PWA', 'Falha ao desregistrar Service Worker.', error);
        });
      })
      .catch((error: unknown) => {
        logger.warn('PWA', 'Erro ao obter registro do Service Worker.', error);
      });
  }
}

