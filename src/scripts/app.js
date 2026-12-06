'use strict';

(function initOmniSystemePro() {
  const statusElement = document.getElementById('app-status');

  function updateConnectionStatus() {
    if (!statusElement) {
      return;
    }
    statusElement.textContent = navigator.onLine ? 'En ligne (mode local prêt)' : 'Hors ligne';
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) {
      return;
    }

    const isSecureContext =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if (!isSecureContext) {
      return;
    }

    window.addEventListener('load', function onWindowLoad() {
      navigator.serviceWorker.register('./sw.js').catch(function onSwError(error) {
        console.warn('Enregistrement du Service Worker ignoré :', error);
      });
    });
  }

  updateConnectionStatus();
  window.addEventListener('online', updateConnectionStatus);
  window.addEventListener('offline', updateConnectionStatus);
  registerServiceWorker();
})();
