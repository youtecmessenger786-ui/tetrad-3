import {check} from './accounting.mjs'

export function canonical(value) {
  return JSON.stringify(value,(_,v)=>{
    if(typeof v==='bigint') return String(v)
    if(v && typeof v==='object' && !Array.isArray(v))
      return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]))
    return v
  })
}

export function unique(rows) {
  const map=new Map()
  for (const x of rows) {
    check(typeof x.id==='string' && x.id.trim() && !map.has(x.id),'Неверный или повторный ID')
    map.set(x.id,x)
  }
  return map
}
