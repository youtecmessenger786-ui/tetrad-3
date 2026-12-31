import test from 'node:test'
import assert from 'node:assert/strict'
import {makeHead} from '../legacy/src/utils/checkpoint.ts'
import {profile,fixture,milk,at,plan} from './fixtures.mjs'
import {stage} from '../src/migration.mjs'
import {snapshot,restore} from '../src/snapshot.mjs'
import {price,qty,total,suggestion,sale,receive,refundPart} from '../src/accounting.mjs'
import {accept,mark,review,list,clearManual} from '../src/purchases.mjs'
const open=()=>stage(profile,[fixture()])
const command=s=>({...profile,id:'op1',at,actor:'buyer',selection:review(s)})
test('Точность и предел строки',()=>{
  assert.equal(qty('0,001'),1n)
  for(const x of ['-1','0.0001','1000000','','1e2']) assert.throws(()=>qty(x))
  assert.throws(()=>price('0.001'))
  assert.equal(total(qty('999999,999'),price('999999999.99')),99999999899000000n)
  assert.equal(total(500n,1n),1n)
})
test('К01. Порог, дробь, дефицит и отсутствие ориентира',()=>{
  const hint=(balance,target)=>suggestion({balance,target})
  assert.equal(hint(3000n,10000n).rank,2)
  assert.equal(hint(2999n,10000n).rank,1)
  assert.equal(hint(200n,1000n).amount,800n)
  assert.equal(hint(-1000n,10000n).amount,11000n)
  assert.equal(hint(0n,0n).amount,null)
  const s=open()
  s.products[0].target=0n
  assert.throws(()=>mark(s,'p',1,'buyer'))
})
test('К02. При массовой очистке сохраняются отмеченный план и его фото',()=>{
  const n={id:'new',name:'',imageDataUrl:'data:image/png;base64,AAAA',quantity:2,createdAt:at}
  const s=stage(profile,[fixture({shoppingNotes:[plan,n]})])
  const m=mark(s,'new',1,'buyer')
  assert.throws(()=>clearManual(m,s.plans))
  const next=clearManual(m,m.plans)
  assert.equal(next.plans.length,1)
  assert.equal(next.plans[0].photo,n.imageDataUrl)
  assert.equal(list(next,'2026-12-31').length,2)
  const result=accept(next,command(next))
  assert.equal(result.products[1].photo,n.imageDataUrl)
  assert.equal(result.incoming[0].sum,null)
})
test('К03. Остаток сотых и возврат второй строки',()=>{
  let item={balance:3000n,value:100n,sell:1200n}
  const costs=[]
  while(item.balance) {
    const result=sale(item,1000n)
    costs.push(result.cost)
    item=result.item
  }
  assert.deepEqual(costs,[33n,34n,33n])
  assert.equal(refundPart(costs[1],1000n,0n,1000n),34n)
})
test('К04. Возврат по долям исходной суммы',()=>{
  assert.equal(refundPart(2n,500n,0n,150n),1n)
  assert.equal(refundPart(2n,500n,150n,350n),1n)
  assert.throws(()=>refundPart(2n,500n,500n,1n))
  assert.equal(refundPart(1n,1000n,500n,500n),0n)
})
test('Д06. Продажа после отметки не меняет купленные 8',async()=>{
  const s=open()
  s.products[0].value=1800n // independently verified fixture
  assert.equal(list(s,at).length,1)
  const m=mark(s,'p',1,'buyer')
  const op=command(m)
  const sold=sale(m.products[0],1000n)
  assert.deepEqual([sold.revenue,sold.cost,sold.profit],[1200n,900n,300n])
  const updated={...m,products:[sold.item]}
  assert.equal(list(updated,at)[0].amount,8000n)
  const end=accept(updated,op)
  assert.deepEqual([end.products[0].balance,end.products[0].value,end.incoming[0].sum],[9000n,8100n,7200n])
  const back=await restore(await snapshot(end),profile)
  assert.equal(accept(back,op),back)
  assert.deepEqual(back.queue,['op1'])
  assert.throws(()=>accept(back,{...op,actor:'other'}))
})
test('Приёмка проверяет состав и не меняет исходник при ошибке второй строки',()=>{
  const n={...plan,id:'new',productId:undefined,quantity:1}
  const s=mark(stage(profile,[fixture({shoppingNotes:[plan,n]})]),'p',1,'a')
  const both=mark(s,'new',1,'b')
  assert.throws(()=>accept(both,command(s)))
  both.plans[1].amount=0n
  assert.throws(()=>accept(both,command(both)))
  assert.equal(both.products[0].balance,2000n)
  assert.equal(review(both).length,2)
})
test('Последняя цена отличается от средней, ориентир не растёт',()=>{
  const item=receive({balance:10000n,value:5000n,target:10000n},10000n,900n,1200n)
  assert.equal(item.lastBuy,900n)
  assert.equal(item.target,10000n)
  assert.equal(sale(item,3000n).profit,1500n)
})
test('Пустая закупка и явный ноль',()=>{
  const item={balance:1000n,value:500n,target:1000n}
  assert.equal(sale(receive(item,1000n,price(''),1200n),1000n).profit,null)
  assert.equal(sale(receive(item,1000n,price('0'),1200n),1000n).profit,950n)
})
test('К05. Покрытие дефицита',()=>{
  const item=receive({balance:-1000n,value:0n,target:10000n},5000n,900n,1200n)
  assert.equal(item.balance,4000n)
  assert.equal(item.value,3600n)
})
test('К07. Дополнение 1500 движений без повтора и без воскрешения удалённого',()=>{
  const move=i=>({id:String(i),type:'sale',productId:'m',productName:'Молоко',createdAt:at,delta:-1,price:12,source:'tap'})
  const first=fixture({products:[{...milk,quantity:7}],movements:Array.from({length:1500},(_,i)=>move(i))})
  delete first.data.completeJournal
  first.data.deletedMovements.gone=at
  const other=fixture({movements:[move('gone'),move('earlier'),move(1)]})
  const before=structuredClone(first)
  const s=stage(profile,[first,other,other])
  assert.deepEqual(s,stage(profile,[first,other]))
  assert.deepEqual(first,before)
  assert.equal(s.history.length,1501)
  assert.equal(s.products[0].balance,7000n)
  assert.deepEqual(s.issues,['legacy1500','product:m'])
  assert.equal(s.history.some(m=>m.receiptId||m.id==='gone'),false)
})
test('Снимок Дневника и его изменения v2',()=>{
  const f=fixture(), next=fixture({products:[{...milk,quantity:7}]})
  const data=makeHead('base',f.data,next.data)
  assert.throws(()=>stage(profile,[{...f,data}]))
  const s=stage(profile,[{...f,data,base:f.data,baseId:'base'}])
  assert.deepEqual(s,stage(profile,[next]))
  assert.equal(s.products[0].value,null)
  assert.equal(s.products[0].estimate,6300n)
})
test('Смена владельца, лавки, версии, повреждение копии',async()=>{
  const f=fixture()
  assert.throws(()=>stage(profile,[{...f,owner:'other'}]))
  assert.throws(()=>stage(profile,[{...f,data:{...f.data,version:6}}]))
  const a=await snapshot(open())
  await assert.rejects(restore(a,{...profile,shopId:'other'}))
  await assert.rejects(restore({...a,text:a.text+' '},profile))
  assert.deepEqual(await snapshot(await restore(a,profile)),a)
})
test('Отсутствующее фото нельзя молча потерять',()=>{
  const photo='data:image/png;base64,AAAA'
  const f=fixture({products:[{...milk,imageDataUrl:photo}]})
  const key=f.data.products[0].imageHash
  assert.deepEqual(stage(profile,[f]).issues,['photo:m'])
  assert.equal(stage(profile,[f],new Map([[key,photo]])).products[0].photo,photo)
})
import {planFor} from '../src/purchases.mjs'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('Ручной план и автоматическое предложение не дублируются',()=>{
  const s=stage(profile,[fixture({shoppingNotes:[]})])
  const p=planFor(s,'m','x',true)
  const m=planFor(p,'m','y')
  assert.equal(planFor(m,'m','z'),m)
  assert.equal(list(m,at).length,1)
  assert.equal(m.plans[0].id,'x')
  assert.equal(m.plans[0].automatic,false)
  assert.equal(list(clearManual(m,m.plans),at)[0].amount,8000n)
})
test('Сбой до и после замены файла, повтор из чистого процесса',t=>{
  const dir=mkdtempSync(join(tmpdir(),'tetrad-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  function run(mode,status=0) {
    const r=spawnSync(process.execPath,['--import','./test/legacy-loader.mjs','test/restart.mjs',mode,join(dir,'shop')],{encoding:'utf8'})
    assert.equal(r.status,status,r.stderr)
    if(mode==='read') return JSON.parse(r.stdout)
  }
  run('initial')
  run('before',41)
  assert.deepEqual(run('read'),['2000',1,0,0])
  run('after',42)
  assert.deepEqual(run('read'),['10000',0,1,1])
  run('retry')
  assert.deepEqual(run('read'),['10000',0,1,1])
})
