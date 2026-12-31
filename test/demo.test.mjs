import test from 'node:test'
import assert from 'node:assert/strict'
import {seedDemo} from '../src/demo.mjs'
import {qty,price} from '../src/accounting.mjs'
import {list,review} from '../src/purchases.mjs'
import {applyLocal,replay,draftLines} from '../src/ledger.mjs'
import {dayReport} from '../src/report.mjs'
import {available,suggest} from '../src/photo-help.mjs'

const profile={demo:true,owner:'demo:sample',shopId:'practice',device:'device'}
const now=new Date(2026,11,30,16)
const localDate=at=>{
  const d=new Date(at)
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
function memory(){
  let opening,shop,cart
  const journal=[]
  return {
    initialize(data){opening=structuredClone(data);shop=data},
    editDraft(id,lines){cart={id,lines:draftLines(lines),revision:1};return cart},
    commit(input){
      const seq=journal.length+1
      const e={...input,day:localDate(input.at),schema:3,clock:seq,seq,seen:{device:seq-1}}
      if(e.type==='sale'){assert.equal(e.id,cart.id);e.lines=cart.lines}
      shop=applyLocal(shop,e)
      if(e.type==='sale'){e.receipt=shop.receipts.at(-1);cart=null}
      if(e.type==='accept')e.delivery=shop.incoming.at(-1)
      journal.push(e)
    },
    inspect(verify=false){
      if(verify)assert.deepEqual(shop,replay(opening,journal,journal.length,'device'))
      return {shop,cart}
    }
  }
}
async function start(db){
  let n=0
  const products=[12,4,16,14,4.9,9,11,18.9,6].map((v,i)=>({
    id:'p'+i,name:'Товар '+i,sell:price(v),lastBuy:price(v)*3n/4n,target:qty(10),photo:'sample'
  }))
  return seedDemo(db,profile,products,()=>String(++n),now)
}
test('Учебная лавка воспроизводит покупки, пять чеков и три позиции закупок',async()=>{
  const db=memory()
  const {shop}=await start(db)
  assert.equal(shop.receipts.length,5)
  assert.equal(shop.incoming.length,1)
  assert.equal(shop.incoming[0].sum,8400n)
  const d=dayReport(shop,localDate(now))
  assert.deepEqual([d.revenue,d.cost,d.profit],[6600n,4950n,1650n])
  assert.deepEqual(list(shop).map(x=>x.productId),['p2','p0','p4'])
  assert.equal(shop.products[2].balance,0n)
  assert.equal(shop.products[0].balance,2000n)
})
test('Создание примера запрещено в собственной лавке',async()=>{
  const db=memory()
  await assert.rejects(()=>seedDemo(db,{...profile,demo:false},Array(9),()=>''),/отдельная/)
  assert.equal(db.inspect().shop,undefined)
})
test('Покупка закончившегося сока, исправление, продажа и возврат',async()=>{
  const db=memory()
  let {shop}=await start(db)
  let n=0
  const send=(type,fields,id='u'+(++n))=>db.commit({...profile,actor:'Тест',id,at:now.toISOString(),type,...fields})
  const juice=shop.plans.find(p=>p.productId==='p2')
  send('mark',{planId:juice.id,version:juice.version,marked:true})
  send('accept',{selection:review(db.inspect().shop)})
  assert.equal(db.inspect().shop.products[2].balance,10000n)
  const milk={productId:'p0',amount:1000n,sell:1200n},line={productId:'p2',amount:1000n,sell:1600n}
  db.editDraft('sell',[milk,line,line])
  assert.equal(db.inspect().cart.lines[1].amount,2000n)
  db.editDraft('sell',[milk,line])
  send('sale',{},'sell')
  assert.equal(db.inspect().shop.receipts.at(-1).revenue,2800n)
  send('refundMany',{receiptId:'sell',items:[{lineId:'sell/0',amount:1000n,paid:1200n},{lineId:'sell/1',amount:1000n,paid:1600n}]})
  shop=db.inspect(true).shop
  assert.equal(shop.products[2].balance,10000n)
  assert.equal(dayReport(shop,localDate(now)).profit,1650n)
})
test('Нет загрузки модели и нет запуска без локальной доступности',async()=>{
  let calls=0
  const model={availability:async()=>'downloadable',create:()=>{calls++}}
  assert.equal(await available(model),false)
  await assert.rejects(()=>suggest({},model),/недоступна/)
  assert.equal(calls,0)
})
test('Подсказка разбирается до применения, сессия закрывается',async()=>{
  let closed=false
  const model={availability:async()=>'available',create:async()=>({prompt:async()=>'Молоко\nСиняя пачка',destroy:()=>{closed=true}})}
  assert.deepEqual(await suggest({},model),{name:'Молоко',description:'Синяя пачка'})
  assert.equal(closed,true)
})
