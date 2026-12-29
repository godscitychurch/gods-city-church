// Shows a short message when the app is opened without internet. It keeps no church records on the phone.
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>No internet</title>
<body style="margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;text-align:center;padding:24px;box-sizing:border-box;background:#14148c;color:#fff;font:17px/1.5 system-ui,sans-serif">
<h1 style="font-size:26px;margin:0 0 8px">No internet</h1><p style="margin:0 0 24px">The church app needs the internet. Check your connection.</p>
<button onclick="location.reload()" style="font:inherit;font-weight:700;border:0;border-radius:12px;padding:14px 26px;background:#fff;color:#14148c">Try again</button></body></html>`
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })))
})
