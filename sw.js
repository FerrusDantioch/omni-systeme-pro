'use strict';

const CACHE_NAME = 'omni-systeme-pro-v3';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './politique-confidentialite-omni-calculateur.html',
  './manifest.webmanifest',
  './src/styles/main.css',
  './src/scripts/app.js',
  './assets/icons/icon.svg'
];

self.addEventListener('install', function onInstall(event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function onCacheOpened(cache) {
        return cache.addAll(APP_SHELL_ASSETS);
      })
      .then(function onAssetsCached() {
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', function onActivate(event) {
  event.waitUntil(
    caches
      .keys()
      .then(function onKeys(keys) {
        return Promise.all(
          keys
            .filter(function isOldCache(key) {
              return key !== CACHE_NAME;
            })
            .map(function deleteOldCache(key) {
              return caches.delete(key);
            })
        );
      })
      .then(function onCleaned() {
        return self.clients.claim();
      })
  );
});

self.addEventListener('fetch', function onFetch(event) {
  const request = event.request;
  if (request.method !== 'GET') {
    return;
  }

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.match(request).then(function onCacheMatch(cachedResponse) {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request).then(function onNetworkResponse(networkResponse) {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseClone = networkResponse.clone();
        caches.open(CACHE_NAME).then(function onCacheOpened(cache) {
          cache.put(request, responseClone);
        });

        return networkResponse;
      });
    })
  );
});
