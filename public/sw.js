// Service worker de Mi Fauna: hace que la app se pueda instalar y recibe las notificaciones push.
// No guarda páginas ni datos en caché (todo se pide siempre al servidor).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Chrome pide un manejador de fetch para ofrecer "Instalar": pasa todo de largo a la red.
self.addEventListener('fetch', () => {});

self.addEventListener('push', (e) => {
  let datos = {};
  try {
    datos = e.data ? e.data.json() : {};
  } catch (err) {
    datos = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(datos.title || 'Mi Fauna', {
      body: datos.body || '',
      icon: '/icono-192.png',
      badge: '/icono-192.png',
      tag: datos.tag || 'mi-fauna',
      renotify: true,
      data: { url: datos.url || '/app.html' },
    })
  );
});

// Al tocar la notificación: abre la app (o la trae al frente si ya estaba abierta).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/app.html', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if (v.url.startsWith(self.location.origin)) {
          v.navigate(url);
          return v.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
