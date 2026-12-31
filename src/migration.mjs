// Offline staging only. Input: separately identified copies of ONE shop.
// The first is the reconciled opening snapshot. Older copies supply history only.
import {expand,computePhotoHash} from './legacy-format.mjs'
import {check,price,qty,total} from './accounting.mjs'

import {unique,canonical} from './records.mjs'
export {unique} from './records.mjs'

export function stage(profile,copies,photos=new Map()) {
  check(profile.owner && profile.shopId && copies.length,'Нет профиля или копии')
  const issues=new Set()
  const history=new Map(), deleted=new Set()
  const states=copies.map(({owner,shopId,data,base,baseId})=>{
    check(owner===profile.owner && shopId===profile.shopId,'Чужая копия')
    if(data.version===2) {
      check(base && baseId && data.base===baseId,'Нет исходного снимка')
      for(const group of ['products','shoppingNotes','movements']) {
        unique(base[group])
        const put=unique(data[group].put)
        check(!data[group].remove.some(id=>put.has(id)),'Конфликт снимка')
      }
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
  const cutoff=Date.parse(current.updatedAt)
  check(Number.isFinite(cutoff),'Нет границы переноса')
  const signatures=states.map(s=>canonical({
    deviceId:s.deviceId,updatedAt:s.updatedAt,complete:s.completeJournal===true
  }))
  const sources=[...new Set(signatures)].sort().map(s=>JSON.parse(s))
  const productsAtCutoff=unique(current.products),plansAtCutoff=unique(current.shoppingNotes)
  for(const s of states) {
    if(!(Date.parse(s.updatedAt)<=cutoff)) issues.add('cutoff:'+s.deviceId)
    if(s!==current) {
      for(const p of s.products) {
        const old=productsAtCutoff.get(p.id)
        if(!old && !Object.hasOwn(current.deletedProducts,p.id)) issues.add('missing-product:'+p.id)
        if(old && (Date.parse(p.updatedAt)>Date.parse(old.updatedAt) ||
          p.updatedAt===old.updatedAt && canonical(p)!==canonical(old))) issues.add('product:'+p.id)
      }
      for(const n of s.shoppingNotes) {
        if(!plansAtCutoff.has(n.id) && !Object.hasOwn(current.deletedNotes,n.id)) issues.add('missing-plan:'+n.id)
        if(plansAtCutoff.has(n.id) && canonical(plansAtCutoff.get(n.id))!==canonical(n))
          issues.add('plan-version:'+n.id)
      }
      for(const id of Object.keys(s.deletedProducts)) if(productsAtCutoff.has(id)) issues.add('deleted-product:'+id)
      for(const id of Object.keys(s.deletedNotes)) if(plansAtCutoff.has(id)) issues.add('deleted-plan:'+id)
    }
    if(s.completeJournal!==true && s.completeJournal) issues.add('journal:'+s.deviceId)
  }
  for(const s of states) for(const m of s.movements) {
    if(deleted.has(m.id)) continue
    if(!(Date.parse(m.createdAt)<=cutoff)) issues.add('date:'+m.id)
    if(!m.productId || !m.createdAt || !Number.isFinite(m.delta) || !['sale','incoming'].includes(m.type))
      issues.add('movement:'+m.id)
    const prev=history.get(m.id)
    if(prev && canonical(prev)!==canonical(m)) issues.add('conflict:'+m.id)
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
  const planned=new Set()
  const plans=current.shoppingNotes.map(n=>{
    if(n.productId && planned.has(n.productId)) issues.add('duplicate-plan:'+n.productId)
    if(n.productId) planned.add(n.productId)
    if(!n.name && !n.imageDataUrl && !n.productId) issues.add('empty-plan:'+n.id)
    check(!Object.hasOwn(current.deletedNotes,n.id),'План одновременно удалён')
    if(n.productId && !ids.has(n.productId)) issues.add('plan:'+n.id)
    return {id:n.id,productId:n.productId??null,name:n.name,note:n.note,
      photo:n.imageDataUrl,createdAt:n.createdAt,amount:n.quantity?qty(n.quantity):null,
      buy:price(n.purchasePrice)||null,sell:price(n.salePrice)||null,
      legacyBuy:price(n.purchasePrice),legacySell:price(n.salePrice),marked:false,version:1}
  })
  return {schema:3,owner:profile.owner,shopId:profile.shopId,cutoff:current.updatedAt,
    source:current.deviceId,sources,products,plans,history:[...history.values()],deleted:[...deleted].sort(),
    issues:[...issues],unknownCosts:products.filter(p=>p.value===null).length}
}
