// Only versioned app files. Never cache user records, authorization or redirected pages.
const version='sellp-shell-__VERSION__'
const shell=new Map(__ASSETS__.map(([file,body])=>[new URL(file,self.registration.scope).href,body]))
for(const [file,encoded] of __BINARY__)shell.set(new URL(file,self.registration.scope).href,Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version)
  for(const [url,body] of shell){
    const type=url.endsWith('/')?'text/html; charset=utf-8':url.endsWith('.css')?'text/css; charset=utf-8':url.endsWith('.webp')?'image/webp':url.endsWith('.png')?'image/png':url.endsWith('.webmanifest')?'application/manifest+json':'text/javascript; charset=utf-8'
    await cache.put(url,new Response(body,{headers:{'Content-Type':type}}))
  }
})().catch(async e=>{
  for(const page of await self.clients.matchAll({includeUncontrolled:true}))page.postMessage({type:'cacheFailure',message:e.message})
  throw e
})))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('sellp-shell-')&&k!==version)await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const req=event.request,asset=new URL(req.url)
  if(req.mode==='navigate'&&asset.pathname===new URL(self.registration.scope).pathname)asset.search=''
  if(req.method!=='GET'||!shell.has(asset.href))return
  event.respondWith((async()=>{
    const cache=await caches.open(version)
    return await cache.match(asset.href)||fetch(req)
  })())
})
