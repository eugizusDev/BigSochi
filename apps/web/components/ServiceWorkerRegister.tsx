'use client';

import { useEffect } from 'react';

// Registered in every environment: the offline-map feature needs the worker in
// development too. The worker itself is deliberately narrow (only .pmtiles and
// navigations), so it does not interfere with Next.js dev traffic.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  }, []);
  return null;
}
