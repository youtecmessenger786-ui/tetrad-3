// Compare the restored opening balance with a separately retained source manifest.
// The manifest is a control total, not proof of Google ownership.
import {check,qty,price,round} from './accounting.mjs'
import {unique,canonical} from './records.mjs'
import {digest} from './snapshot.mjs'

export function daily(history,timeZone) {
  const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
  const days=new Map(),issues=[]
  for(const m of history) {
    const timestamp=Date.parse(m.createdAt)
    if(!Number.isFinite(timestamp)) { issues.push('date:'+m.id); continue }
    const date=calendar.format(timestamp)
    if(!days.has(date)) days.set(date,{date,sales:0,purchases:0,adjustments:0,
      revenue:0n,incoming:0n,unknownPrices:0,unknownCosts:0})
    const row=days.get(date)
    if(m.adjustment===true) { row.adjustments++; continue }
    try {
      const sale=m.type==='sale'
      check((sale || m.type==='incoming') && Number.isFinite(m.delta) &&
        (sale?m.delta<0:m.delta>0),'Неверное движение')
      const q=qty(Math.abs(m.delta))
      const p=price(sale?m.price:m.purchasePrice)
      if(sale) {
        row.sales++
        if(!price(m.purchasePrice)) row.unknownCosts++
      } else row.purchases++
      // Old zeros and missing prices are ambiguous. Report known amounts separately.
      if(!p) row.unknownPrices++
      else row[sale?'revenue':'incoming']+=q*p
    } catch { issues.push('movement:'+m.id) }
  }
  // Preserve the old report's day-level rounding for comparison only.
  for(const row of days.values()) {
    row.revenue=String(round(row.revenue,1000n))
    row.incoming=String(round(row.incoming,1000n))
  }
  return {days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),issues}
}

export async function manifest(shop,timeZone) {
  check(timeZone && shop.schema===3 && shop.owner && shop.shopId,'Нужны лавка и часовой пояс')
  const {days,issues}=daily(shop.history,timeZone)
  const groups={}
  for(const key of ['products','plans','history']) {
    unique(shop[key])
    groups[key]=[]
    for(const row of shop[key]) groups[key].push([row.id,await digest(canonical(row))])
    groups[key].sort(([a],[b])=>a<b?-1:a>b?1:0)
  }
  let knownValue=0n,unknownCosts=0,photos=0,deficits=0,unknownSell=0
  for(const p of shop.products) {
    if(p.balance<0n) deficits++
    if(p.photo) photos++
    if(p.value===null) unknownCosts++
    else knownValue+=p.value
    if(p.sell===null) unknownSell++
  }
  return {owner:shop.owner,shopId:shop.shopId,cutoff:shop.cutoff,source:shop.source,
    sources:shop.sources,deleted:shop.deleted,timeZone,groups,days,photos,deficits,
    unknownSell,unknownCosts,knownValue:String(knownValue),issues:[...new Set([...shop.issues,...issues])]}
}

export async function reconcile(shop,expected,devices) {
  check(Array.isArray(devices) && devices.length,'Не указан список устройств')
  const actual=await manifest(shop,expected.timeZone)
  const problems=new Set([...actual.issues,...expected.issues])
  for(const device of devices)
    if(!actual.sources.some(s=>s.deviceId===device)) problems.add('missing-device:'+device)
  for(const source of actual.sources)
    if(!devices.includes(source.deviceId)) problems.add('unexpected-device:'+source.deviceId)
  for(const key of Object.keys(actual)) {
    if(key==='groups') continue
    if(canonical(actual[key])!==canonical(expected[key])) problems.add(key)
  }
  for(const [group,rows] of Object.entries(actual.groups)) {
    const before=new Map(expected.groups[group]),after=new Map(rows)
    for(const id of new Set([...before.keys(),...after.keys()]))
      if(before.get(id)!==after.get(id)) problems.add(group+':'+id)
  }
  if(shop.incoming?.length || shop.queue?.length || shop.receipts?.length) problems.add('not-opening')
  return {matched:problems.size===0,problems:[...problems],actual}
}
