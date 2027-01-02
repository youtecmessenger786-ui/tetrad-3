// Creates a disposable browser test host without modifying the release directory.
import {cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync} from 'node:fs'
import {resolve, join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'

const root=resolve(import.meta.dirname,'..')
const id='qa-'+randomUUID()
const base=join(root,'qa-dist')
const dest=join(base,id)
if(existsSync(dest))throw Error('Test destination already exists')
execFileSync(process.execPath,['build.mjs'],{cwd:root})
mkdirSync(dest,{recursive:true})
cpSync(join(root,'src'),join(dest,'src'),{recursive:true})
cpSync(join(root,'browser-test'),join(dest,'browser-test'),{recursive:true})
function* paths(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const file=join(dir,entry.name)
    if(entry.isDirectory())yield* paths(file)
    else yield file
  }
}
for(const [language,folder,locale] of [['ru','app','ru-RU'],['en','en-app','en-US']]){
  const app=join(dest,folder)
  cpSync(join(root,'dist'),app,{recursive:true})
  const prefix=id+'-'+language+'-'
  for(const path of paths(app)){
    if(!/\.(m?js)$/.test(path))continue
    let code=readFileSync(path,'utf8')
      .replaceAll("const locale=navigator.languages?.[0]||'ru'","const locale='"+locale+"'")
      .replaceAll("return languages.map(s=>s.toLowerCase().split('-')[0]).find(s=>s==='ru'||s==='en')||'en'","return '"+language+"'")
    for(const key of ['tetrad04.profile','tetrad06.demo','tetrad06.mode','tetrad06.seen.','tetrad04.cols','sellp.tab','sellp-shell-']){
      code=code.replaceAll(key,prefix+key)
    }
    code=code.replaceAll('await cache.match(asset.href)||fetch(req)','await cache.match(asset.href)||Response.error()')
    writeFileSync(path,code)
  }
}
console.log('Test directory: '+base)
console.log('Serve: python3 -m http.server 8000 --bind 127.0.0.1 --directory qa-dist')
console.log('Open: http://127.0.0.1:8000/'+id+'/browser-test/qa.html')
