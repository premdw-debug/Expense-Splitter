// Caches the app shell only. Cross-origin requests (all of Supabase) are never touched.
const CACHE = 'shell-v2'
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const html = await (await fetch('/', { cache: 'reload' })).text()
    // Vite's hashed file names are only known from the built page
    await cache.addAll([...SHELL, ...(html.match(/\/assets\/[^"']+/g) ?? [])])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

async function save(key, response) {
  if (response.ok) await (await caches.open(CACHE)).put(key, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  if (request.mode === 'navigate') {
    // Network first, so a new deploy shows up right away
    event.respondWith(fetch(request).then((r) => save('/', r)).catch(() => caches.match('/')))
  } else if (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((r) => save(request, r))))
  }
})
