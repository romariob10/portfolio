'use strict';

const cacheName = 'pun-pet-offline-v1';
const cachePrefix = 'pun-pet-offline-';
const assets = [
  './', './index.html', './style.css', './pet.js', './manifest.webmanifest',
  './grain.png', './icon.png', './icon-maskable.png', './touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => caches.delete(key)),
  )));
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    try {
      return await fetch(event.request);
    } catch (error) {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      if (event.request.mode === 'navigate') return await cache.match('./') ?? Response.error();
      throw error;
    }
  })());
});
