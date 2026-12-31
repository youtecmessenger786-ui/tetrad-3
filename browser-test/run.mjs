import {stage} from '../src/migration.mjs'
import {manifest,reconcile} from '../src/audit.mjs'
import {openLocal} from '../src/storage.mjs'
import {review} from '../src/purchases.mjs'
import {snapshot,restore} from '../src/snapshot.mjs'

const output=document.querySelector('pre')
output.textContent=''
const log=s=>output.textContent+=s+'\n'
function expect(ok,label) {if(!ok) throw Error(label); log('✓ '+label)}
async function fails(fn) {try {await fn();return false} catch {return true}}
const profile={owner:'test@example.invalid',shopId:'milk-'+crypto.randomUUID(),
  device:'one',timeZone:'Asia/Dushanbe'}
const at='2026-12-30T19:00:00Z'
const source={owner:profile.owner,shopId:profile.shopId,data:{
  version:1,completeJournal:true,deviceId:'legacy',updatedAt:at,
  products:[{id:'milk',name:'Молоко',quantity:2,maxQuantity:10,salePrice:12,purchasePrice:9,updatedAt:at}],
  movements:[{id:'old',productId:'milk',type:'sale',delta:-1,price:12,createdAt:at}],
  shoppingNotes:[{id:'plan',productId:'milk',name:'Молоко',purchasePrice:9,salePrice:12,createdAt:at}],
  deletedMovements:{},deletedProducts:{},deletedNotes:{}
}}
const initial=stage(profile,[source])
const command=(type,id,fields)=>({owner:profile.owner,shopId:profile.shopId,device:'one',
  at:'2026-12-30T20:00:00Z',actor:'Тест',type,id,...fields})
const line=amount=>({productId:'milk',amount,sell:1200n})
// Deliberately damage only the generated test database, never a real profile.
const dbName='tetrad3-test:'+JSON.stringify([profile.owner,profile.shopId,profile.device])
async function inject(work) {
  const request=indexedDB.open(dbName)
  const raw=await new Promise((ok,no)=>{request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error)})
  try {
    const tx=raw.transaction(['events','state','pending'],'readwrite')
    await new Promise((ok,no)=>{
      tx.oncomplete=ok
      tx.onabort=()=>no(tx.error)
      work(tx.objectStore('state'),tx.objectStore('events'),tx.objectStore('pending'))
    })
  } finally {raw.close()}
}
const sessions=[]
async function open(p=profile) {
  const db=await openLocal(p)
  sessions.push(db)
  return db
}
async function run() {
  const baseline=await manifest(initial,profile.timeZone)
  const copyOfSource=await restore(await snapshot(stage(profile,[source,source])),profile)
  const fresh=await open({...profile,device:'fresh'})
  await fresh.initialize(copyOfSource)
  const imported=(await fresh.inspect()).shop
  const report=await reconcile(imported,baseline,['legacy'])
  expect(report.matched && imported.products[0].balance===2000n && imported.products[0].value===null &&
    imported.history.length===1 && report.actual.days[0].revenue==='1200','Дневник → снимок → чистая база → сверка')
  fresh.close()
  // Independently verified cost in the §1.2 fixture, never inferred from the old price.
  initial.products[0].value=1800n
  initial.unknownCosts=0
  let db=await open()
  expect(await fails(()=>db.inspect()),'Нет пустой лавки до подключения')
  await db.initialize(initial)
  expect(await fails(()=>db.initialize(initial)),'Повторный импорт не заменяет лавку')
  await db.commit(command('mark','m1',{planId:'plan',version:1,marked:true}))
  const selection=review((await db.inspect()).shop)
  await db.editDraft('sale1',[line(3000n)],0)
  const bad=command('sale','sale1',{revision:1})
  expect(await fails(()=>db.commit(bad)),'Превышение остатка отклонено')
  db.close()
  expect(await fails(()=>db.inspect()),'Закрытый профиль недоступен')
  db=await open()
  const recovered=await db.inspect()
  expect(recovered.cart.lines[0].amount===3000n && recovered.seq===1 &&
    recovered.shop.plans[0].marked && recovered.pending.length===1,'Чек и отметка вернулись после сбоя')
  for(const key of ['owner','shopId','device']) {
    const other=await open({...profile,[key]:'other-'+crypto.randomUUID()})
    expect(await fails(()=>other.inspect()),'Изоляция '+key)
    other.close()
  }
  await db.editDraft('sale1',[line(500n),line(500n)],1)
  const sell=command('sale','sale1',{revision:2})
  const twin=await open()
  const [a,b]=await Promise.all([db.commit(sell),twin.commit(sell)])
  expect(a.seq===b.seq && a.receipt.lines.length===1 && a.receipt.revenue===1200n &&
    a.receipt.day==='2026-12-31','Два соединения, одна продажа, дата лавки')
  expect(await fails(()=>db.commit({...sell,actor:'Другой'})),'Конфликт ID остановлен')
  await inject((_,events,pending)=>pending.add(999,'in1'))
  const receive=command('accept','in1',{selection})
  expect(await fails(()=>db.commit(receive)),'Отказ записи очереди')
  const aborted=await db.inspect()
  expect(aborted.seq===2 && aborted.shop.plans[0].marked && aborted.shop.products[0].balance===1000n,
    'При сбое очереди закупка не списана и не принята')
  await inject((_,events,pending)=>pending.delete('in1'))
  await db.commit(receive)
  await db.commit(receive)
  const end=await db.inspect()
  expect(end.seq===3 && end.pending.length===3 && !end.cart && end.shop.products[0].balance===9000n &&
    end.shop.products[0].value===8100n && end.shop.incoming[0].sum===7200n,'Д06. Одна приёмка и остаток 9')
  const copy=await snapshot(end.shop)
  expect((await restore(copy,profile)).receipts[0].lines[0].cost===900n,'Снимок содержит себестоимость чека')
  const replayed=await twin.inspect(true)
  expect((await snapshot(replayed.shop)).hash===copy.hash,'Полное повторение журнала')
  await inject(state=>state.delete('current'))
  expect(await fails(()=>db.inspect()),'Нет пустого каталога при потере текущего снимка')
  expect((await snapshot((await db.inspect(true)).shop)).hash===copy.hash,'Восстановление после потери снимка')
  await inject((_,events)=>events.delete(2))
  expect(await fails(()=>db.inspect(true)),'Пропуск события блокирует восстановление')
  await inject((_,events)=>events.add(a,2))
  expect((await db.inspect()).seq===3,'После дозагрузки прежняя копия цела')
  await inject(state=>state.put({...initial,products:[]},'opening'))
  expect(await fails(()=>db.inspect(true)),'Повреждённый начальный снимок отклонён')
  expect((await snapshot((await db.inspect()).shop)).hash===copy.hash,'Исправная копия не заменена')
  log('PASS')
}
run().catch(e=>log('FAIL '+e.message+' '+e.stack)).finally(()=>sessions.forEach(db=>db.close()))
