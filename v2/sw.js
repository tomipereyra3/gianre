// La versión de prueba se terminó: se borra lo que guardó y se da de baja.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gianre2-')).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister()),
  ),
);
