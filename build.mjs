import {stripTypeScriptTypes} from 'node:module'
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const dir='dist'
mkdirSync(dir,{recursive:true})
cpSync('web',dir,{recursive:true})
cpSync('src',dir+'/src',{recursive:true})
for(const name of ['image','visualMatch']) writeFileSync(dir+'/'+name+'.mjs',
  stripTypeScriptTypes(readFileSync('legacy/src/utils/'+name+'.ts','utf8')))
