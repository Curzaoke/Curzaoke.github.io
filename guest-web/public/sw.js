/* Curzaoke PWA Service Worker — Background Web Push Stage Alerts */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {
    title: "🎤 It's Your Turn at Curzaoke!",
    body: 'Head up to the stage — the mic is waiting for you!',
    tag: 'curzaoke-stage-call',
    url: './?tab=mine',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) data.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './curzaoke-pick.png',
      badge: './favicon.png',
      tag: data.tag || 'curzaoke-stage-call',
      renotify: true,
      requireInteraction: true,
      vibrate: [220, 90, 220, 90, 420],
      data: { url: data.url || './?tab=mine' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './?tab=mine';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'OPEN_MY_QUEUE' });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
