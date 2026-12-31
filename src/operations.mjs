import {check,refundPart,sale,receive} from './accounting.mjs'
import {unique} from './records.mjs'
import {planFor} from './purchases.mjs'

function money(p) {
  check(p===null || typeof p==='bigint' && p>=0n && p<=99999999999n,'Проверьте цену')
}
function amount(q,zero=false) {
  check(typeof q==='bigint' && q>=(zero?0n:1n) && q<=999999999n,'Проверьте количество')
}
export function refundQuote(shop,receiptId,lineId,q) {
  const line=shop.receipts?.find(x=>x.id===receiptId)?.lines.find(x=>x.lineId===lineId)
  check(line,'Нет исходной строки')
  const returned=(shop.returns??[]).filter(x=>x.lineId===lineId).reduce((s,x)=>s+x.amount,0n)
  if(q===undefined) return line.amount-returned
  amount(q)
  return {lineId,receiptId,productId:line.productId,name:line.name,amount:q,
    refund:refundPart(line.revenue,line.amount,returned,q),cost:refundPart(line.cost,line.amount,returned,q)}
}
export function operate(shop,e) {
  const {type,id,day,at,actor,productId,planId,version}=e
  const meta={id,day,at,actor}
  const products=unique(shop.products)
  let plans=shop.plans, deferred=shop.deferred??[]
  const plan=plans.find(x=>x.id===planId)
  const item=products.get(productId)
  const result=()=>({...shop,products:[...products.values()],plans,deferred})
  if(type==='refundMany'){
    check(e.items?.length && new Set(e.items.map(l=>l.lineId)).size===e.items.length,'Проверьте строки возврата')
    return e.items.reduce((current,{lineId,amount,paid},index)=>{
      const next=operate(current,{...meta,type:'refund',id:id+'/'+index,receiptId:e.receiptId,lineId,amount,paid})
      next.returns.at(-1).group=id
      return next
    },shop)
  }
  if(type==='refund') {
    const r=refundQuote(shop,e.receiptId,e.lineId,e.amount)
    check(e.paid===r.refund,'Сумма изменилась, проверьте возврат')
    const p=products.get(r.productId)
    check(p && p.balance>=0n,'Нужна сверка остатка')
    products.set(p.id,{...p,hidden:false,balance:p.balance+r.amount,
      value:p.value===null || r.cost===null?null:p.value+r.cost})
    return {...result(),returns:[...(shop.returns??[]),{...meta,...r,paid:e.paid}]}
  }
  if(type==='savePlan') {
    check(typeof planId==='string' && planId && (plan?.version??0)===version &&
      (!plan || plan.productId===productId),'План изменился')
    check(!shop.incoming?.some(x=>x.lines.some(l=>l.id===planId)),'Уже принято')
    check(!productId || item && !item.hidden && !plans.some(x=>x.productId===productId && x.id!==planId),'Проверьте товар')
    const {name,photo,description,buy,sell,marked}=e
    check(name?.trim() || photo,'Введите название или выберите фото')
    if(e.amount!==null || marked) amount(e.amount)
    money(buy); money(sell)
    if(item) products.set(productId,{...item,name,photo,description})
    const next={id:planId,version:version+1,productId,name,photo,description,amount:e.amount,
      buy,sell,marked,markedBy:marked?actor:null,createdAt:plan?.createdAt??at,automatic:!!e.automatic}
    plans=plan?plans.map(x=>x===plan?next:x):[...plans,next]
    deferred=deferred.filter(x=>x.productId!==productId)
    return result()
  }
  if(type==='dismiss') {
    check(plan && plan.version===version || !planId && item && !plans.some(x=>x.productId===productId),'Позиция изменилась')
    if(plan) check(plan.productId===productId,'План изменился')
    plans=plans.filter(x=>x!==plan)
    if(item && (item.balance<=0n || item.balance*100n<item.target*30n))
      deferred=[...deferred.filter(x=>x.productId!==productId),{productId,day}]
    return {...result(),dismissed:{id,plan,productId}}
  }
  if(type==='undoDismiss') {
    const old=shop.dismissed
    check(old && old.id===e.original && (!old.productId || !plans.some(x=>x.productId===old.productId)),'Список изменился')
    if(old.plan) plans=[...plans,{...old.plan,version:old.plan.version+1}]
    deferred=deferred.filter(x=>x.productId!==old.productId)
    return {...result(),dismissed:null}
  }
  if(type==='unmark') {
    for(const {id,version} of e.selection) {
      const x=plans.find(p=>p.id===id)
      check(x?.version===version,'Список изменился')
      plans=plans.map(p=>p!==x?p:{...p,marked:false,markedBy:null,version:version+1})
    }
    return result()
  }
  if(type==='edit') {
    check(item && !item.hidden && (e.name?.trim()||e.photo),'Укажите название')
    money(e.sell); amount(e.target,true)
    products.set(productId,{...item,name:e.name,description:e.description,sell:e.sell,target:e.target,photo:e.photo})
    return result()
  }
  if(type==='correct') {
    check(item && !item.hidden && item.balance===e.before,'Остаток изменился')
    amount(e.amount,true)
    const delta=e.amount-item.balance
    check(delta!==0n,'Количество не изменилось')
    money(e.buy)
    const next=delta>0n?receive(item,delta,e.buy,item.sell):sale({...item,sell:0n},-delta,true).item
    products.set(productId,{...item,balance:next.balance,value:next.value})
    return {...result(),corrections:[...(shop.corrections??[]),{...meta,productId,delta,before:item.balance,after:e.amount,buy:e.buy,reason:e.reason}]}
  }
  if(type==='removeStock'||type==='hide') {
    const lines=[]
    for(const {id,balance} of e.items) {
      const p=products.get(id)
      check(p && p.balance===balance,'Остаток изменился')
      if(type==='hide') {
        check(!balance && !plans.some(x=>x.productId===id),'Есть остаток или открытая закупка')
        products.set(id,{...p,hidden:true})
      } else if(balance>0n) {
        lines.push({productId:id,amount:balance,value:p.value})
        products.set(id,{...p,balance:0n,value:0n})
      }
    }
    return type==='hide'?result():{...result(),losses:[...(shop.losses??[]),{...meta,lines}]}
  }
  if(type==='undoStock') {
    const loss=shop.losses?.find(x=>x.id===e.original)
    check(loss && !loss.undo,'Списание уже отменено')
    for(const l of loss.lines) {
      const p=products.get(l.productId)
      products.set(p.id,{...p,hidden:false,balance:p.balance+l.amount,
        value:p.value===null || l.value===null?null:p.value+l.value})
    }
    return {...result(),losses:shop.losses.map(x=>x===loss?{...x,undo:meta}:x)}
  }
  if(type==='batchPlan') return e.items.reduce((s,x)=>planFor(s,x.id,x.planId),shop)
  throw Error('Неизвестная операция')
}
