// HIPER PERFORMANCE v1.5.1 — public application shell only; never touches IndexedDB.
const VERSION = '1.5.1';
const CACHE = 'hiper-homologacao-shell-v'+VERSION;
const SCOPE = self.registration.scope;
const absolute = path => new URL(path,SCOPE).href;
const INDEX = absolute('index.html?v='+VERSION);
const APP = absolute('app.js?v='+VERSION);
const SHELL = [INDEX,APP,absolute('style.css?v='+VERSION),absolute('manifest.webmanifest'),absolute('icon-192.png'),absolute('icon-512.png')];
const isCurrentIndex = html => html.includes('AMBIENTE DE HOMOLOGAÇÃO · v'+VERSION+'</small>') && html.includes('app.js?v='+VERSION+'"');
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    // Versioned URLs and explicit reload prevent repopulating the new cache with a previous release.
    const responses=await Promise.all(SHELL.map(url=>fetch(new Request(url,{cache:'reload'}))));
    if(responses.some(response=>!response.ok))throw Error('Shell incompleto');
    if(!isCurrentIndex(await responses[0].clone().text()) || !(await responses[1].clone().text()).startsWith('// HIPER PERFORMANCE '+VERSION+' —'))throw Error('Publicação ainda não sincronizada');
    const cache=await caches.open(CACHE);
    await Promise.all(SHELL.map((url,i)=>cache.put(url,responses[i])));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith('hiper-homologacao-shell-')&&key!==CACHE).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(SCOPE))return;
  const scopeURL=new URL(SCOPE);
  if(request.mode==='navigate'&&(url.pathname===scopeURL.pathname||url.pathname===scopeURL.pathname+'index.html')){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      // Check the network for this release, but never downgrade or mix two release shells.
      try{
        const response=await fetch(new Request(INDEX,{cache:'no-store',signal:AbortSignal.timeout(4000)}));
        if(response.ok&&isCurrentIndex(await response.clone().text()))return response;
      }catch{/* Offline: use validated installation shell. */}
      return (await cache.match(INDEX))||Response.error();
    })());
  }else if(SHELL.includes(url.href)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      return (await cache.match(url.href))||fetch(request);
    })());
  }
  // Other requests, including imported private backups, are not cached.
});

