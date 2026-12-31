import {check,receive,suggestion,total} from './accounting.mjs'

// As in ShoppingListView.restockEntries, manual and automatic reasons share one row.
export function list(shop,day) {
  const byProduct=new Map(), rows=[]
  for(const p of shop.plans) {
    if(!p.productId) rows.push({...p,rank:3})
    else {
      check(!byProduct.has(p.productId),'Сверьте повторные планы')
      byProduct.set(p.productId,p)
    }
  }
  for(const item of shop.products) {
    if(item.hidden) continue
    const p=byProduct.get(item.id)
    const {rank,amount}=suggestion(item)
    if(!p && (rank===2 || day && shop.deferred?.some(d=>d.productId===item.id && d.day===day))) continue
    rows.push({...p,productId:item.id,name:item.name,rank,amount:p?.amount??amount})
  }
  return rows.sort((a,b)=>a.rank-b.rank)
}

function verified(shop,id,version) {
  const p=shop.plans.find(p=>p.id===id)
  check(p && p.version===version,'Список изменился. Проверьте ещё раз')
  return p
}

export function mark(shop,id,version,actor,marked=true) {
  const p=verified(shop,id,version)
  const item=shop.products.find(i=>i.id===p.productId)
  const amount=p.amount??(item && suggestion(item).amount)
  if(marked) check(actor && amount>0n,'Укажите количество')
  return {...shop,plans:shop.plans.map(x=>x!==p?x:
    {...p,amount:marked?amount:p.amount,marked,markedBy:marked?actor:null,version:version+1})}
}

export function clearManual(shop,selection) {
  const remove=new Set()
  for(const {id,version} of selection) {
    const p=verified(shop,id,version)
    if(!p.marked && !p.automatic) remove.add(id)
  }
  return {...shop,plans:shop.plans.filter(p=>!remove.has(p.id))}
}

export const review = shop => shop.plans.filter(p=>p.marked).map(({id,version})=>({id,version}))
const same=(a,b)=>a.length===b.length && a.every((x,i)=>x.id===b[i].id && x.version===b[i].version)

// Pure transaction proposal. Publish only after durable local commit.
export function accept(shop,command) {
  const {id,owner,shopId,actor,at,selection}=command
  check(id && actor && at && owner===shop.owner && shopId===shop.shopId,'Проверьте профиль')
  const prior=shop.incoming?.find(r=>r.id===id)
  if(prior) {
    check(prior.at===at && prior.actor===actor && same(selection,prior.selection),'Конфликт ID')
    return shop
  }
  check(selection.length && same(selection,review(shop)),'Список изменился. Проверьте ещё раз')
  const products=new Map(shop.products.map(p=>[p.id,p]))
  const lines=selection.map(({id,version})=>{
    const plan=verified(shop,id,version)
    const {amount,buy,sell}=plan
    const productId=plan.productId??('new:'+id)
    check(plan.productId ? products.has(productId) : !products.has(productId),'Проверьте товар')
    const item=products.get(productId)??{id:productId,name:plan.name,photo:plan.photo,description:plan.description,
      balance:0n,value:0n,target:0n,sell:null}
    check(item.name || item.photo,'Добавьте название или фото')
    const next=receive(item,amount,buy,sell??item.sell)
    products.set(productId,{...next,lastBuyAt:at})
    return {id,version,productId,name:item.name,amount,buy,sell:next.sell,sum:total(amount,buy)}
  })
  const sum=lines.some(l=>l.sum===null)?null:lines.reduce((n,l)=>n+l.sum,0n)
  return {...shop,products:[...products.values()],plans:shop.plans.filter(p=>!p.marked),
    incoming:[...(shop.incoming??[]),structuredClone({...command,lines,sum})],
    queue:[...(shop.queue??[]),id]}
}

// Pin the suggestion only after an explicit edit or mark.
export function planFor(shop,productId,id,automatic=false) {
  const existing=shop.plans.find(p=>p.productId===productId)
  const item=shop.products.find(i=>i.id===productId)
  check(item && id,'Проверьте товар')
  check(!shop.incoming?.some(r=>r.lines.some(l=>l.id===id)),'Этот план уже принят')
  const deferred=(shop.deferred??[]).filter(x=>x.productId!==productId)
  if(existing) {
    if(automatic || !existing.automatic) return shop
    return {...shop,deferred,plans:shop.plans.map(p=>p===existing?
      {...p,automatic:false,version:p.version+1}:p)}
  }
  check(!shop.plans.some(p=>p.id===id),'Повторный ID плана')
  const plan={id,productId,name:item.name,automatic,amount:null,marked:false,version:1,
    buy:null,sell:null}
  return {...shop,deferred,plans:[...shop.plans,plan]}
}
