import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import vm from 'node:vm'
import {join,resolve} from 'node:path'
const root=resolve(import.meta.dirname,'..')
test('Sellp: сборка и автономная оболочка целиком',async()=>{
  // This is an isolated Service Worker API simulation; browser acceptance is separate.
  execFileSync(process.execPath,['build.mjs'],{cwd:root})
  const source=await readFile(join(root,'dist','sw.js'),'utf8'),scope='https://qa.invalid/'
  const handlers={},cachesByName=new Map()
  let claimed=false,network=0
  const caches={
    open:async key=>{
      if(!cachesByName.has(key))cachesByName.set(key,new Map())
      const data=cachesByName.get(key)
      return {put:async(k,v)=>data.set(k,v.clone()),match:async k=>data.get(k)?.clone()}
    },
    keys:async()=>[...cachesByName.keys()],delete:async k=>cachesByName.delete(k)
  }
  vm.runInNewContext(source,{URL,Response,Uint8Array,atob,caches,fetch:async()=>{network++;throw Error('OFFLINE')},
    self:{registration:{scope},addEventListener:(type,fn)=>handlers[type]=fn,clients:{matchAll:async()=>[],claim:async()=>{claimed=true}}}})
  let task
  handlers.install({waitUntil:p=>task=p});await task
  await caches.open('sellp-shell-obsolete')
  await caches.open('user-cache')
  handlers.activate({waitUntil:p=>task=p});await task
  assert.equal(claimed,true)
  assert.deepEqual((await caches.keys()).filter(k=>k.startsWith('sellp-shell-')).length,1)
  assert.ok((await caches.keys()).includes('user-cache'))
  const wanted=['','start.mjs','language.mjs','en.mjs','app.mjs','style.css','products.webp','manifest.webmanifest','icon-192.png','icon-512.png','image.mjs','visualMatch.mjs',
    ...(await readdir(join(root,'dist/src'))).filter(f=>f.endsWith('.mjs')).map(f=>'src/'+f)]
  for(const name of wanted){
    let response
    handlers.fetch({request:{method:'GET',mode:name?'same-origin':'navigate',url:scope+name},respondWith:p=>response=p})
    const r=await response
    assert.equal(r.status,200,name)
    const bytes=Buffer.from(await r.arrayBuffer())
    const expected=await readFile(join(root,'dist',name||'index.html'))
    assert.deepEqual(bytes,expected,name)
  }
  let cached
  handlers.fetch({request:{method:'GET',mode:'navigate',url:scope+'?demo=1&v=7'},respondWith:p=>cached=p})
  assert.equal((await cached).status,200)
  handlers.fetch({request:{method:'GET',mode:'cors',url:'https://another.invalid/user.json'},respondWith:()=>{throw Error('must not intercept')}})
  handlers.fetch({request:{method:'POST',mode:'same-origin',url:scope},respondWith:()=>{throw Error('must not intercept')}})
  assert.equal(network,0,'No network fallback needed for bundled shell')
})
