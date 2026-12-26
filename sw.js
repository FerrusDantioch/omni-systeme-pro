'use strict';

const CACHE_NAME = 'omni-systeme-pro-v12';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './confidentialite.html',
  './politique-confidentialite-omni-calculateur.html',
  './manifest.webmanifest',
  './src/styles/main.css',
  './src/scripts/app.js',
  './assets/icons/icon.svg'
];

function isHtmlRequest(request, requestUrl) {
  const acceptHeader = request.headers.get('accept') || '';
  return (
    request.mode === 'navigate' ||
    requestUrl.pathname.endsWith('/') ||
    requestUrl.pathname.endsWith('.html') ||
    acceptHeader.includes('text/html')
  );
}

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

  if (isHtmlRequest(request, requestUrl)) {
    event.respondWith(
      fetch(request)
        .then(function onNetworkHtml(networkResponse) {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then(function onCacheOpened(cache) {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(function onNetworkError() {
          return caches.match(request).then(function onCacheMatch(cachedResponse) {
            if (cachedResponse) {
              return cachedResponse;
            }
            if (request.mode === 'navigate') {
              return caches.match('./index.html').then(function onIndexFallback(indexResponse) {
                return indexResponse || Response.error();
              });
            }
            return Response.error();
          });
        })
    );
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
