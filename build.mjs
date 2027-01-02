import {stripTypeScriptTypes} from 'node:module'
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const dir='dist'
mkdirSync(dir,{recursive:true})
cpSync('web',dir,{recursive:true})
cpSync('src',dir+'/src',{recursive:true})
for(const name of ['image','visualMatch']) writeFileSync(dir+'/'+name+'.mjs',
  stripTypeScriptTypes(readFileSync('legacy/src/utils/'+name+'.ts','utf8')))
import {createHash} from 'node:crypto'

const files=['index.html','style.css','app.mjs','visualMatch.mjs','image.mjs',
  ...['catalog','demo','photo-help','accounting','ledger','records','operations','purchases','report','backup','snapshot','storage'].map(name=>'src/'+name+'.mjs')]
const hash=createHash('sha256')
for(const f of files)hash.update(f).update(readFileSync(dir+'/'+f))
writeFileSync(dir+'/sw.js',readFileSync('worker-template.js','utf8')
  .replace('__ASSETS__',()=>JSON.stringify(files.map(f=>[f==='index.html'?'./':f,readFileSync(dir+'/'+f,'utf8')])))
  .replace('__VERSION__',hash.digest('hex').slice(0,16)))
