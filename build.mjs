import {cpSync,mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const dir='dist'
mkdirSync(dir,{recursive:true})
cpSync('web',dir,{recursive:true})
cpSync('src',dir+'/src',{recursive:true})
// Generate the English UI from the shared code and its label dictionary.
const labels=JSON.parse(readFileSync('english.json','utf8'))
const english=readFileSync('web/app.mjs','utf8')
  .replace(/[А-ЯёЁа-я][А-ЯёЁа-я .,!?—·\/-]*/gu,word=>{
    const key=word.trim()
    return Object.hasOwn(labels,key)?word.replace(key,labels[key]):word
  })
  .replace("e.message==='Shop changed'","e.message==='Лавка изменилась'")
  .replace("const errorText=message=>message","const messages="+JSON.stringify(labels)+"\nconst errorText=message=>messages[message]??(/[а-я]/i.test(message)?'Check the values and try again.':message)")
writeFileSync(dir+'/en.mjs',english)
const files=['language.mjs','start.mjs','en.mjs','index.html','style.css','app.mjs','visualMatch.mjs','image.mjs','manifest.webmanifest',...readdirSync(dir+'/src').filter(f=>f.endsWith('.mjs')).map(f=>'src/'+f)]
const binary=['products.webp','icon-192.png','icon-512.png']
const hash=createHash('sha256').update(readFileSync('worker-template.js'))
for(const f of [...files,...binary])hash.update(f).update(readFileSync(dir+'/'+f))
writeFileSync(dir+'/sw.js',readFileSync('worker-template.js','utf8')
  .replace('__ASSETS__',()=>JSON.stringify(files.map(f=>[f==='index.html'?'./':f,readFileSync(dir+'/'+f,'utf8')])))
  .replace('__BINARY__',()=>JSON.stringify(binary.map(f=>[f,readFileSync(dir+'/'+f).toString('base64')])))
  .replace('__VERSION__',hash.digest('hex').slice(0,16)))
