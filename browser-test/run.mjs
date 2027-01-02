import {encodeBackup,decodeBackup} from '../src/backup.mjs'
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
  const saved=await encodeBackup(await db.archive(),'Тест')
  const parsed=await decodeBackup(saved)
  const restored=await openLocal({...profile,copy:crypto.randomUUID()})
  sessions.push(restored)
  await restored.importArchive(parsed.data)
  expect((await snapshot((await restored.inspect(true)).shop)).hash===copy.hash,'Копия 05 повторяет остатки и историю')
  expect(await fails(()=>restored.importArchive(parsed.data)),'Запрет перезаписи существующей лавки')
  expect(await fails(()=>decodeBackup(saved.replace('Тест','Иное'))),'Повреждённая выгрузка отклонена')
  await restored.shopping({draft:{name:'Чай',a:'3'},edits:[]})
  expect((await restored.shopping()).draft.a==='3','Черновик закупки сохранён')
  await restored.editDraft('temp',[line(1000n)],0)
  await restored.editDraft('temp',[],1)
  expect((await restored.inspect(true)).undo[0].amount===1000n,'Отмена очистки доступна после восстановления')
  const refund=command('refundMany','back',{receiptId:end.shop.receipts[0].id,
    items:[{lineId:end.shop.receipts[0].lines[0].lineId,amount:1000n,paid:1200n}]})
  await restored.commit(refund,3)
  await restored.commit(refund,3)
  expect((await restored.inspect(true)).shop.products[0].balance===10000n,'Возврат после восстановления, повтор без задвоения')
  expect((await db.inspect()).shop.products[0].balance===9000n,'Исходная лавка не изменена')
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
  // Separate scratch profile: rounded zero and draft backup.
  const zProfile={...profile,shopId:'zero-'+crypto.randomUUID()}
  const zero=await open(zProfile)
  const opening={schema:3,owner:zProfile.owner,shopId:zProfile.shopId,products:[{id:'tiny',name:'Tiny',balance:1000n,value:1n,sell:1n,target:1000n}],plans:[],history:[],issues:[],unknownCosts:0}
  await zero.initialize(opening)
  await zero.editDraft('z1',[{productId:'tiny',amount:100n,sell:1n}],0)
  const z={...zProfile,actor:'QA',id:'z1',type:'sale',at,revision:1}
  delete z.timeZone
  expect(await fails(()=>zero.commit(z)),'Нулевая сумма без подтверждения заблокирована')
  expect((await zero.inspect()).cart.lines[0].amount===100n,'Неудачная запись сохраняет чек')
  await zero.shopping({draft:{name:'QA draft',a:'7'},edits:[]})
  const archive=await decodeBackup(await encodeBackup(await zero.archive(),'QA'))
  const copyProfile={...zProfile,copy:crypto.randomUUID()}
  const zeroCopy=await open(copyProfile)
  await zeroCopy.importArchive(archive.data)
  expect((await zeroCopy.inspect()).cart.lines[0].amount===100n&&(await zeroCopy.shopping()).draft.name==='QA draft','Копия восстанавливает чек и черновик закупки')
  await zero.commit({...z,confirmZero:true})
  expect((await zero.inspect()).shop.products[0].balance===900n,'Подтверждённая нулевая строка записана один раз')
  log('PASS')
}
run().catch(e=>log('FAIL '+e.message+' '+e.stack)).finally(()=>sessions.forEach(db=>db.close()))
