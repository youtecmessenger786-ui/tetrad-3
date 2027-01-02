import test from 'node:test'
import assert from 'node:assert/strict'
import {systemLanguage} from '../web/language.mjs'
import {qty,price,total,suggestion,receive,sale,refundPart} from '../src/accounting.mjs'
import {historyDays,dayReport} from '../src/report.mjs'
import {search,candidates} from '../src/catalog.mjs'
import {available,suggest} from '../src/photo-help.mjs'

test('Sellp: системный язык и английский резерв',()=>{
  assert.equal(systemLanguage(['ru-RU','en-US']),'ru')
  assert.equal(systemLanguage(['en-US','ru']),'en')
  assert.equal(systemLanguage(['tg-TJ']),'en')
})
test('Sellp: малые дроби и округление без потери денег',()=>{
  assert.equal(total(qty('0,1'),price('0,01')),0n)
  assert.equal(total(qty('0,5'),price('0,03')),2n)
  assert.equal(refundPart(2n,500n,0n,150n)+refundPart(2n,500n,150n,350n),2n)
  let p={balance:3000n,value:100n,sell:55n}
  const costs=[]
  for(let i=0;i<3;i++){let r=sale(p,1000n);costs.push(r.cost);p=r.item}
  assert.equal(costs.reduce((a,b)=>a+b,0n),100n)
  assert.equal(p.balance,0n)
})
test('Sellp: недостача и пустой ориентир',()=>{
  assert.deepEqual(suggestion({target:0n,balance:0n}),{rank:0,amount:null})
  assert.deepEqual(suggestion({target:1000n,balance:200n}),{rank:1,amount:800n})
  assert.equal(suggestion({target:10000n,balance:-1000n}).amount,11000n)
  assert.equal(receive({balance:-1000n,value:0n,target:10000n},2000n,100n,150n).value,100n)
})
test('Sellp: сгруппированная история совпадает с дневными отчётами',()=>{
  const r={day:'2027-01-01',revenue:100n,lines:[{productId:'milk',name:'Milk',revenue:100n,cost:60n}]}
  const shop={receipts:[r,{...r,day:'2027-01-02'}],returns:[{day:'2027-01-02',group:'back',paid:20n,cost:12n},{day:'2027-01-02',group:'back',paid:5n,cost:3n}]}
  for(const x of historyDays(shop,'2027-01-03')){
    const d=dayReport(shop,x.day)
    assert.equal(x.revenue,d.revenue);assert.equal(x.receipts,d.receipts.length);assert.equal(x.refunds,d.refunds)
  }
})
test('Sellp: при отсутствии локальной модели загрузки нет',async()=>{
  let created=0
  const model={availability:async()=> 'downloadable',create:async()=>{created++;throw Error('download')}}
  assert.equal(await available(model),false);await assert.rejects(()=>suggest({},model));assert.equal(created,0)
})
test('Sellp: поиск по большой витрине, регистр и фасовка',()=>{
  const p=Array.from({length:2000},(_,i)=>({id:String(i),name:'Товар '+i,balance:1000n}))
  p.push({id:'milk',name:'Молоко 0,5 л',balance:1000n})
  assert.equal(search(p,'МОЛОКО 0.5l')[0].id,'milk')
  assert.deepEqual(candidates([{productId:'milk',confidence:'high',score:.95},{productId:'other',confidence:'low',score:.55}]).map(x=>x.productId),['milk'])
})
