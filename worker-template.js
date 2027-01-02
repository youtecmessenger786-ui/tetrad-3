// Only versioned application files. No profile data, redirects, OAuth URLs or external resources.
const version='tetrad-shell-__VERSION__'
// Build embeds the static shell only. Never cache the private host's sign-in responses.
const shell=new Map(__ASSETS__.map(([file,body])=>[new URL(file,self.registration.scope).href,body]))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version)
  for(const [url,body] of shell){
    const type=url.endsWith('/')?'text/html':url.endsWith('.css')?'text/css':'text/javascript'
    await cache.put(url,new Response(body,{headers:{'Content-Type':type+'; charset=utf-8'}}))
  }
})().catch(async e=>{
  for(const page of await self.clients.matchAll({includeUncontrolled:true}))page.postMessage({type:'cacheFailure',message:e.message})
  throw e
})))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('tetrad-shell-')&&k!==version)await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const req=event.request
  const asset=new URL(req.url)
  if(asset.search==='?v=07')asset.search=''
  if(asset.search==='?demo=1'&&req.mode==='navigate')asset.search=''
  if(req.method!=='GET'||!shell.has(asset.href))return
  event.respondWith((async()=>{
    const cache=await caches.open(version)
    const local=await cache.match(asset.href)
    if(req.mode==='navigate'){
      try{return await fetch(req)}catch{return local||Response.error()}
    }
    return local||fetch(req)
  })())
})
