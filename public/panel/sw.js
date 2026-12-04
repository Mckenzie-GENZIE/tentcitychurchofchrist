'use strict';

// Shows phone notifications for the church admin dashboard.
// This file does not store or cache anything.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Church notification', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Church notification';
  const options = {
    body: data.body || '',
    icon: '/images/logo.png',
    badge: '/images/logo.png',
    tag: data.tag || 'church',
    renotify: true,
    data: { url: data.url || '/panel/dashboard', tab: data.tab || 'notifications' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  const url = info.url || '/panel/dashboard';
  const tab = info.tab || 'notifications';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.indexOf('/panel/dashboard') !== -1 && 'focus' in client) {
          client.postMessage({ type: 'open-tab', tab: tab });
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});