import {total} from './accounting.mjs'

const sum=(items,f)=>items.reduce((n,x)=>n+f(x),0n)
export function dayReport(shop,day){
  const onDay=r=>r.day===day
  const receipts=(shop.receipts??[]).filter(onDay).reverse()
  const returns=(shop.returns??[]).filter(onDay).reverse()
  const sales=receipts.flatMap(r=>r.lines)
  const turnover=sum(sales,l=>l.revenue),paid=sum(returns,l=>l.paid)
  const cost=sum(sales,l=>l.cost??0n)-sum(returns,l=>l.cost??0n)
  const missing=[...sales,...returns].filter(l=>l.cost==null)
  const profit=sum(sales,l=>l.cost==null?0n:l.revenue)-sum(returns,l=>l.cost==null?0n:l.paid)-cost
  const losses=(shop.losses??[]).flatMap(x=>x.lines.map(l=>({...l,
    sign:Number(onDay(x))-Number(x.undo?.day===day)}))).filter(l=>l.sign)
  const loss=sum(losses,l=>BigInt(l.sign)*(l.value??0n))
  const popular=new Map()
  for(const l of sales){
    const prev=popular.get(l.productId)
    popular.set(l.productId,{name:l.name,revenue:l.revenue+(prev?.revenue??0n)})
  }
  return {day,receipts,returns,turnover,paid,revenue:turnover-paid,cost,profit,missing,
    refunds:new Set(returns.map(l=>l.group??l.id)).size,loss,unknownLoss:losses.some(l=>l.value==null),
    popular:[...popular.values()].sort((a,b)=>a.revenue>b.revenue?-1:a.revenue===b.revenue?0:1)}
}
export function stockReport(shop){
  const items=shop.products.filter(p=>p.balance>0n)
  return {value:sum(items,p=>p.value??0n),retail:sum(items,p=>total(p.balance,p.sell)??0n),
    missing:items.filter(p=>p.value==null||p.sell==null)}
}

// Day list needs only grouped totals; avoid replaying every report for all dates.
export function historyDays(shop,today){
  const days=new Map()
  const get=day=>{
    if(!days.has(day))days.set(day,{day,revenue:0n,receipts:0,groups:new Set()})
    return days.get(day)
  }
  get(today)
  for(const r of shop.receipts??[]){const d=get(r.day);d.revenue+=r.revenue;d.receipts++}
  for(const r of shop.returns??[]){const d=get(r.day);d.revenue-=r.paid;d.groups.add(r.group??r.id)}
  return [...days.values()].sort((a,b)=>b.day.localeCompare(a.day)).map(({groups,...d})=>({...d,refunds:groups.size}))
}
