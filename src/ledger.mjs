import {operate} from './operations.mjs'
import {check,sale} from './accounting.mjs'
import {accept,mark,planFor,clearManual} from './purchases.mjs'
import {canonical,unique} from './records.mjs'

export function validateOpening(shop,profile) {
  check(shop?.schema===3 && shop.owner===profile.owner && shop.shopId===profile.shopId &&
    profile.owner && profile.shopId && !shop.issues.length,'Нужна проверенная копия лавки')
  for(const rows of [shop.products,shop.plans,shop.history]) unique(rows)
  for(const p of shop.products) {
    check(typeof p.balance==='bigint' && typeof p.target==='bigint' && p.target>=0n &&
      (p.value===null || typeof p.value==='bigint' && p.value>=0n) &&
      (p.balance>0n || p.value===0n) &&
      (p.sell===null || typeof p.sell==='bigint' && p.sell>=0n && p.sell<=99999999999n),
      'Неверный начальный баланс')
  }
  check(!shop.receipts?.length && !shop.incoming?.length && !shop.queue?.length,'Ожидается начальная копия')
}

export function draftLines(lines) {
  const merged=new Map()
  for(const {productId,amount,sell} of lines) {
    check(typeof productId==='string' && productId && typeof amount==='bigint' && amount>0n &&
      typeof sell==='bigint' && sell>=0n && sell<=99999999999n,'Проверьте строку чека')
    const prev=merged.get(productId)
    check(!prev || prev.sell===sell,'Изменилась цена')
    const sum=amount+(prev?.amount??0n)
    check(sum<=999999999n,'Превышен предел количества')
    merged.set(productId,{productId,amount:sum,sell})
  }
  return [...merged.values()]
}

function sell(shop,event) {
  const products=unique(shop.products)
  const lines=draftLines(event.lines).map((line,index)=>{
    const p=products.get(line.productId)
    check(p && !p.hidden && p.sell===line.sell,'Изменилась цена')
    const {item,revenue,cost}=sale(p,line.amount,event.confirmZero===true)
    products.set(p.id,item)
    return {...line,lineId:event.id+'/'+index,name:p.name,revenue,cost}
  })
  check(lines.length,'Пустой чек')
  const revenue=lines.reduce((v,x)=>v+x.revenue,0n)
  const receipt={id:event.id,receiptId:event.id,actor:event.actor,device:event.device,
    at:event.at,day:event.day,lines,revenue,incomplete:lines.some(x=>x.cost===null)}
  return {...shop,products:[...products.values()],receipts:[...(shop.receipts??[]),receipt]}
}

// Local events only. Concurrent device journals require a separate merge step.
export function applyLocal(shop,event) {
  const {id,owner,shopId,actor,device,at,type}=event
  check(event.schema===3 && owner===shop.owner && shopId===shop.shopId &&
    id && actor && device && Number.isFinite(Date.parse(at)),'Проверьте событие')
  let result
  switch(type) {
    case 'sale': result=sell(shop,event); break
    case 'plan': result=planFor(shop,event.productId,event.planId,event.automatic); break
    case 'mark': result=mark(shop,event.planId,event.version,actor,event.marked); break
    case 'clear': result=clearManual(shop,event.selection); break
    case 'accept': {
      const {selection,day}=event
      result=accept(shop,{id,owner,shopId,actor,device,at,day,selection})
      break
    }
    default: result=operate(shop,event)
  }
  return {...result,queue:[...(shop.queue??[]),id],
    unknownCosts:result.products.filter(p=>p.value===null).length}
}

export function replay(opening,events,count,device) {
  validateOpening(opening,opening)
  let shop=opening
  const ids=new Map()
  for(const e of events) {
    if(ids.has(e.id)) {
      check(ids.get(e.id)===canonical(e),'Конфликт ID')
      continue
    }
    check(e.device===device && e.seq===ids.size+1 && e.clock===e.seq &&
      e.seen?.[device]===e.seq-1,'Обновление не завершено')
    ids.set(e.id,canonical(e))
    shop=applyLocal(shop,e)
    if(e.type==='sale') check(canonical(e.receipt)===canonical(shop.receipts.at(-1)),'Повреждён чек')
    if(e.type==='accept') check(canonical(e.delivery)===canonical(shop.incoming.at(-1)),'Повреждена приёмка')
  }
  check(ids.size===count,'Обновление не завершено')
  return shop
}
