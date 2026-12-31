// Fault injection harness only. Each invocation starts a clean Node process.
import {readFile,writeFile,rename} from 'node:fs/promises'
import {snapshot,restore} from '../src/snapshot.mjs'
import {fixture,profile,at} from './fixtures.mjs'
import {stage} from '../src/migration.mjs'
import {accept,mark} from '../src/purchases.mjs'
const [, , mode, path]=process.argv
let s
if(mode==='initial') s=mark(stage(profile,[fixture()]),'p',1,'buyer')
else s=await restore(JSON.parse(await readFile(path,'utf8')),profile)
if(mode==='read') {
  console.log(JSON.stringify([String(s.products[0].balance),s.plans.filter(p=>p.marked).length,
    s.incoming?.length??0,s.queue?.length??0]))
} else {
  if(mode!=='initial') s=accept(s,{...profile,id:'op',actor:'buyer',at,selection:[{id:'p',version:2}]})
  await writeFile(path+'.tmp',JSON.stringify(await snapshot(s)),{flush:true})
  if(mode==='before') process.exit(41)
  await rename(path+'.tmp',path)
  if(mode==='after') process.exit(42)
}
