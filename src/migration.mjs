// Offline staging only. Input: separately identified copies of ONE shop.
// The first is the reconciled opening snapshot. Older copies supply history only.
import {expand} from '../legacy/src/utils/checkpoint.ts'
import {computePhotoHash} from '../legacy/src/utils/multiDeviceSync.ts'
import {check,price,qty,total} from './accounting.mjs'

export function unique(rows) {
  const map=new Map()
  for (const x of rows) {
    check(typeof x.id==='string' && x.id.trim() && !map.has(x.id),'Неверный или повторный ID')
    map.set(x.id,x)
  }
  return map
}

export function stage(profile,copies,photos=new Map()) {
  check(profile.owner && profile.shopId && copies.length,'Нет профиля или копии')
  const issues=new Set()
  const history=new Map(), deleted=new Set()
  const states=copies.map(({owner,shopId,data,base,baseId})=>{
    check(owner===profile.owner && shopId===profile.shopId,'Чужая копия')
    if(data.version===2) {
      check(base && baseId && data.base===baseId,'Нет исходного снимка')
      data=expand(base,data)
    }
    check(data.version===1 && data.deviceId && data.updatedAt && data.deletedMovements &&
      data.deletedProducts && data.deletedNotes,'Неполная или неизвестная схема')
    for(const rows of [data.products,data.movements,data.shoppingNotes]) unique(rows)
    if(!data.completeJournal) issues.add(data.movements.length===1500?'legacy1500':'history')
    for(const id of Object.keys(data.deletedMovements)) deleted.add(id)
    return data
  })
  const current=states[0]
  for(const s of states) for(const m of s.movements) {
    if(deleted.has(m.id)) continue
    if(!m.productId || !m.createdAt || !Number.isFinite(m.delta) || !['sale','incoming'].includes(m.type))
      issues.add('movement:'+m.id)
    const prev=history.get(m.id)
    if(prev && JSON.stringify(prev)!==JSON.stringify(m)) issues.add('conflict:'+m.id)
    if(!prev) history.set(m.id,structuredClone(m))
  }
  const products=current.products.map(p=>{
    check(!Object.hasOwn(current.deletedProducts,p.id),'Товар одновременно удалён')
    const q=qty(p.quantity), deficit=qty(p.deficit??0)
    check(!q || !deficit,'Остаток и дефицит одновременно')
    const key=p.imageHash || p.imageRef
    const photo=key ? photos.get(key) : null
    if(key && (!photo || (p.imageHash && computePhotoHash(photo)!==key))) issues.add('photo:'+p.id)
    if(!p.name && !photo) issues.add('name:'+p.id)
    const buy=price(p.purchasePrice)
    // A zero in old data may have been an empty field.
    return {id:p.id,name:p.name,description:p.aiDescription,updatedAt:p.updatedAt,
      photo:issues.has('photo:'+p.id)?null:photo,photoKey:key??null,
      balance:q-deficit,target:qty(p.maxQuantity??0),sell:price(p.salePrice)||null,
      legacySell:price(p.salePrice),legacyBuy:buy,lastBuy:null,
      estimate:buy?total(q,buy):null,value:q===0n?0n:null}
  })
  const ids=unique(products)
  const plans=current.shoppingNotes.map(n=>{
    check(!Object.hasOwn(current.deletedNotes,n.id),'План одновременно удалён')
    if(n.productId && !ids.has(n.productId)) issues.add('plan:'+n.id)
    return {id:n.id,productId:n.productId??null,name:n.name,note:n.note,
      photo:n.imageDataUrl,createdAt:n.createdAt,amount:n.quantity?qty(n.quantity):null,
      buy:price(n.purchasePrice)||null,sell:price(n.salePrice)||null,
      legacyBuy:price(n.purchasePrice),legacySell:price(n.salePrice),marked:false,version:1}
  })
  return {schema:3,owner:profile.owner,shopId:profile.shopId,cutoff:current.updatedAt,
    source:current.deviceId,products,plans,history:[...history.values()],deleted:[...deleted].sort(),
    issues:[...issues],unknownCosts:products.filter(p=>p.value===null).length}
}
