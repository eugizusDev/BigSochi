'use client';

import { useEffect } from 'react';

// Registered in every environment: the offline-map feature needs the worker in
// development too. The downloaded planner is used only if the network fails.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  }, []);
  return null;
}
