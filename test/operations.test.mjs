import test from 'node:test'
import assert from 'node:assert/strict'
import {applyLocal} from '../src/ledger.mjs'
import {list,review} from '../src/purchases.mjs'
import {snapshot,restore} from '../src/snapshot.mjs'
function store(balance=3000n,value=100n,sell=100n){
  let data={schema:3,owner:'o',shopId:'s',plans:[],history:[],products:[
    {id:'p',name:'A',balance,value,sell,target:10000n}]}
  let i=0
  return {read:()=>data,send(type,fields,day='2026-12-01'){
    const id='e'+(++i)
    data=applyLocal(data,{schema:3,device:'d',owner:'o',shopId:'s',actor:'U',id,
      day,at:day+'T08:00:00Z',type,...fields})
    return id
  },sell(amount){return this.send('sale',{lines:[{amount,productId:'p',sell}]})}}
}
test('К03 • возврат второй строки восстанавливает 34 сотых',()=>{
  const s=store()
  s.sell(1000n);const receiptId=s.sell(1000n);s.sell(1000n)
  s.send('refund',{receiptId,lineId:receiptId+'/0',amount:1000n,paid:100n})
  const {products,returns,receipts}=s.read()
  assert.equal(products[0].balance,1000n)
  assert.equal(products[0].value,34n)
  assert.equal(receipts.reduce((n,r)=>n+r.lines[0].cost,0n)-returns[0].cost,66n)
})
test('К04 • дробные возвраты в разные дни, запрет повтора и снимок',async()=>{
  const s=store(500n,1n,3n),receiptId=s.sell(500n)
  const back=(amount,day)=>s.send('refund',{receiptId,lineId:receiptId+'/0',paid:1n,amount},day)
  back(150n,'2026-12-02');back(350n,'2026-12-03')
  assert.deepEqual(s.read().returns.map(x=>[x.day,x.paid]),[['2026-12-02',1n],['2026-12-03',1n]])
  assert.throws(()=>back(1n),/сверх/)
  assert.deepEqual(await restore(await snapshot(s.read()),s.read()),s.read())
})
test('Д06 • один план, зафиксированные 8, продажа и приёмка',()=>{
  const s=store(2000n,1800n,1200n)
  for(let i=0;i<2;i++)s.send('batchPlan',{items:[{id:'p',planId:'m'+i}]})
  assert.equal(list(s.read()).length,1)
  s.send('savePlan',{productId:'p',name:'A',version:1,planId:'m0',marked:true,amount:8000n,buy:900n,sell:1200n})
  s.sell(1000n)
  const selection=review(s.read())
  s.send('accept',{selection})
  assert.throws(()=>s.send('accept',{selection}))
  assert.equal(s.read().products[0].value,8100n)
  assert.equal(s.read().incoming[0].sum,7200n)
})
test('Неизвестная цена не даёт нулевую себестоимость',()=>{
  const s=store()
  s.send('savePlan',{productId:null,name:'Б',version:0,planId:'b',marked:true,amount:1000n,buy:null,sell:120n})
  s.send('accept',{selection:review(s.read())})
  assert.equal(s.read().incoming[0].sum,null)
  s.send('sale',{lines:[{productId:'new:b',amount:500n,sell:120n}]})
  assert.equal(s.read().receipts[0].incomplete,true)
})
test('Снятие, обратное движение и запрет повторной отмены',()=>{
  const s=store()
  const original=s.send('removeStock',{items:[{id:'p',balance:3000n}]})
  s.send('undoStock',{original})
  assert.equal(s.read().products[0].value,100n)
  assert.throws(()=>s.send('undoStock',{original}))
})
