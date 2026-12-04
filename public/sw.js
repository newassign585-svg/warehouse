const CACHE_NAME = 'dockflow-v3';
// Only cache non-versioned assets; _next/static files have hashes and must
// never be served stale — doing so causes "ChunkLoadError" after redeployment.
const urlsToCache = [
  '/',
  '/manifest.json',
];

// Install event - cache only stable resources
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('SW: opening cache');
        return cache.addAll(urlsToCache);
      })
      .catch((error) => {
        console.log('SW: cache install failed:', error);
      })
  );
  // Skip waiting so the new SW activates immediately
  self.skipWaiting();
});

// Fetch event
self.addEventListener('fetch', (event) => {
  // Never intercept or cache non-GET requests (POST, PATCH, DELETE) or /api/ routes
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/')) return;

  // ALWAYS go network-first for Next.js built assets (hashed filenames).
  // These change on every deployment; never serve from cache.
  if (url.pathname.startsWith('/_next/')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        // If offline and we somehow have it cached, use it; otherwise fail.
        return caches.match(event.request);
      })
    );
    return;
  }

  // For everything else: stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => cached); // fall back to cached when offline

      return cached || networkFetch;
    })
  );
});

// Activate event - cleanup old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('SW: deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Background sync for offline data
self.addEventListener('sync', (event) => {
  if (event.tag === 'background-sync') {
    event.waitUntil(doBackgroundSync());
  }
});

function doBackgroundSync() {
  // Implement background sync logic here
  console.log('Background sync triggered');
}

// Push notifications (optional)
self.addEventListener('push', (event) => {
  const options = {
    body: event.data ? event.data.text() : 'New DockFlow notification',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-72x72.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: '2'
    },
    actions: [
      {
        action: 'explore', 
        title: 'View Details',
        icon: '/icons/checkmark.png'
      },
      {
        action: 'close', 
        title: 'Close',
        icon: '/icons/xmark.png'
      },
    ]
  };
  
  event.waitUntil(
    self.registration.showNotification('DockFlow', options)
  );
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  if (event.action === 'explore') {
    event.waitUntil(
      clients.openWindow('/dashboard')
    );
  }
});