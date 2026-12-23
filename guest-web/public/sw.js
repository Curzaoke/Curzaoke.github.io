/* Curzaoke PWA Service Worker — High-Priority Heads-Up Stage Alerts + Quick Replies */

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
    mode: 'now',
    requestId: '',
    gigId: 'main',
    guestUid: '',
    apiBase: '',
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

  const actions =
    (data.mode === 'now' || data.mode === 'next') && data.requestId
      ? [
          { action: 'on_my_way', title: 'On My Way' },
          { action: 'need_minute', title: 'Need 1 Min' },
        ]
      : [{ action: 'open_queue', title: 'Open Curzaoke' }];

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './icon-maskable-512.png',
      badge: './icon-192.png',
      tag: data.tag || 'curzaoke-stage-alert',
      renotify: true,
      requireInteraction: data.mode === 'now',
      silent: false,
      /* Signature Curzaoke "da-da-DAAA!" stage pulse */
      vibrate: [120, 60, 120, 60, 320],
      actions,
      data,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  const d = (event.notification && event.notification.data) || {};
  event.notification.close();

  if (
    (event.action === 'on_my_way' || event.action === 'need_minute') &&
    d.requestId &&
    d.apiBase &&
    d.guestUid
  ) {
    const reply = event.action === 'need_minute' ? 'need_minute' : 'on_my_way';
    const endpoint =
      d.apiBase.replace(/\/+$/, '') +
      '/api/requests/' +
      encodeURIComponent(d.requestId) +
      '/on-my-way?gig=' +
      encodeURIComponent(d.gigId || 'main');

    const ackTitle =
      reply === 'need_minute'
        ? 'Curzaoke — Told the DJ (1 min)'
        : 'Curzaoke — DJ notified';
    const ackBody =
      reply === 'need_minute'
        ? 'Grab your drink and head towards the stage — your 1-minute timer is running.'
        : 'Your 60-second stage timer has started. See you at the mic.';

    event.waitUntil(
      fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Uid': d.guestUid,
        },
        body: JSON.stringify({ reply }),
      })
        .catch(() => {})
        .then(() =>
          self.registration.showNotification(ackTitle, {
            body: ackBody,
            icon: './icon-maskable-512.png',
            badge: './icon-192.png',
            tag: 'curzaoke-quick-reply-ack',
            silent: true,
          })
        )
        .then(() => openOrFocusClient(d.url || './?tab=mine'))
    );
    return;
  }

  event.waitUntil(openOrFocusClient(d.url || './?tab=mine'));
});

function openOrFocusClient(targetUrl) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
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
  });
}
