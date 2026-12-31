import test from 'node:test'
import assert from 'node:assert/strict'
import {stage} from '../src/migration.mjs'
import {manifest,reconcile,daily} from '../src/audit.mjs'
import {snapshot,restore} from '../src/snapshot.mjs'
import {fixture,profile,at,milk,plan} from './fixtures.mjs'
import {validateOpening} from '../src/ledger.mjs'
const zone='Asia/Dushanbe'
const m={id:'a',createdAt:at,type:'sale',productId:'m',delta:-1,price:12,source:'tap'}
test('Сверка на чистой копии и повторный перенос без повторного списания',async()=>{
  const f=fixture({movements:[m],products:[milk,{...milk,id:'d',quantity:0,deficit:1}]})
  const before=await manifest(stage(profile,[f]),zone)
  const clean=await restore(await snapshot(stage(profile,[f,f])),profile)
  assert.equal((await reconcile(clean,before,['one'])).matched,true)
  assert.deepEqual([before.unknownCosts,before.deficits,before.days[0].revenue],[1,1,'1200'])
  assert.deepEqual(clean.products.map(p=>p.balance),[2000n,-1000n])
  assert.equal(clean.history[0].receiptId,undefined)
})
test('Сверка выявляет замену фото, пропуск устройства, изменение плана и истории',async()=>{
  const shop=stage(profile,[fixture({movements:[m]})])
  const expected=await manifest(shop,zone)
  shop.products[0].photo='different'
  shop.history[0].price=15
  shop.plans[0].sell=1000n
  const r=await reconcile(shop,expected,['one','two'])
  assert.equal(r.matched,false)
  for(const issue of ['missing-device:two','products:m','plans:p','history:a','days'])
    assert.ok(r.problems.includes(issue))
})
test('День лавки, поправка и неизвестная цена не превращаются в выручку',()=>{
  const {days}=daily([{...m,createdAt:'2026-12-30T18:59:59Z'}, {...m,id:'b',price:0},
    {...m,id:'c',adjustment:true},{...m,id:'d',type:'incoming',delta:3,purchasePrice:7}],zone)
  assert.deepEqual(days.map(x=>[x.date,x.revenue,x.incoming,x.adjustments,x.unknownPrices]),
    [['2026-12-30','1200','0',0,0],['2026-12-31','0','2100',1,1]])
  assert.equal(days[0].unknownCosts,1)
})
test('Суммы Дневника сверяются до построчного округления',()=>{
  const row={...m,price:0.01,delta:-0.5}
  assert.equal(daily([row,{...row,id:'b'}],zone).days[0].revenue,'1')
})
test('Дубли планов, чужие цены одного времени, запоздавшая запись блокируют перенос',()=>{
  const a=fixture({shoppingNotes:[plan,{...plan,id:'p2'}]})
  const b=fixture({products:[{...milk,salePrice:20}],movements:[{...m,createdAt:'2027-01-01T00:00:00Z'}]})
  const shop=stage(profile,[a,b])
  for(const issue of ['duplicate-plan:m','product:m','date:a']) assert.ok(shop.issues.includes(issue))
  assert.throws(()=>validateOpening(shop,profile))
})
test('Старый ноль остаётся неоднозначным, неполная история не проходит сверку сама с собой',async()=>{
  const f=fixture({products:[{...milk,salePrice:0,purchasePrice:0}]})
  delete f.data.completeJournal
  const shop=stage(profile,[f])
  assert.equal(shop.products[0].sell,null)
  assert.equal(shop.products[0].legacyBuy,0n)
  assert.equal((await reconcile(shop,await manifest(shop,zone),['one'])).matched,false)
})
test('Пропуск товара и удалённый план в старой копии видны при сверке',()=>{
  const a=fixture(),b=fixture({products:[{...milk,id:'x'}],shoppingNotes:[]})
  b.data.deletedNotes.p=at
  const shop=stage(profile,[a,b])
  assert.ok(shop.issues.includes('missing-product:x'))
  assert.ok(shop.issues.includes('deleted-plan:p'))
})
test('Одинаковая история с другим порядком ключей не конфликтует',()=>{
  const a=fixture({movements:[m]})
  const b=fixture({movements:[Object.fromEntries(Object.entries(m).reverse())]})
  assert.deepEqual(stage(profile,[a,b]).issues,[])
  b.data.movements[0].price=20
  assert.deepEqual(stage(profile,[a,b]).issues,['conflict:a'])
})
import {expand as originalExpand,makeHead} from '../legacy/src/utils/checkpoint.ts'
import {computePhotoHash as originalPhoto} from '../legacy/src/utils/multiDeviceSync.ts'
import {expand,computePhotoHash} from '../src/legacy-format.mjs'
test('Совместимость с исходными функциями Дневника для v2 и фото',()=>{
  const base=fixture().data
  const next=fixture({products:[{...milk,quantity:9},{...milk,id:'new'}],shoppingNotes:[],movements:[m]}).data
  const head=makeHead('backup',base,next)
  assert.deepEqual(expand(base,head),originalExpand(base,head))
  for(const data of ['','/assets/milk.jpg','data:image/png;base64,'+'ABC'.repeat(9000)])
    assert.equal(computePhotoHash(data),originalPhoto(data))
})
