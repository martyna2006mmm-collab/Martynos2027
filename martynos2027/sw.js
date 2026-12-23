const C='mrt27-4789def8e6',F=['./', 'index.html', 'cloud.js', 'vendor/supabase.js', 'manifest.json', 'fonts/fonts.css', 'fonts/05b2806855.woff2', 'fonts/1d61358a74.woff2', 'fonts/4136269b36.woff2', 'fonts/48d1e9cdfb.woff2', 'fonts/8ca1b7f250.woff2', 'fonts/e8eef872a5.woff2', 'icons/apple-180.png', 'icons/favicon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('mrt27-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(C).then(x=>x.put('./',c));return r}).catch(()=>caches.match('./')));return}
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});
