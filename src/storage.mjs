import {digest} from './snapshot.mjs'
import {check,total} from './accounting.mjs'
import {canonical} from './records.mjs'
import {applyLocal,draftLines,replay,validateOpening} from './ledger.mjs'

// One database per account, shop and installation. No tokens or Google calls.
const keyOf=p=>JSON.stringify([p.owner,p.shopId,p.device])
const read=req=>new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
})
const names=['state','events','pending','draft']
export async function openLocal(context) {
  const {owner,shopId,device,timeZone}=context
  check([owner,shopId,device,timeZone].every(s=>typeof s==='string'&&s.trim()),'Нужен профиль')
  const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
  const request=indexedDB.open('tetrad3-test:'+keyOf(context)+(context.copy?':'+context.copy:''),1)
  request.onupgradeneeded=()=>{
    const db=request.result
    for(const name of names) db.createObjectStore(name)
    request.transaction.objectStore('events').createIndex('id','id',{unique:true})
  }
  const db=await read(request)
  let closed=false
  const active=new Set()
  function close() {
    closed=true
    for(const tx of active) { try {tx.abort()} catch {} }
    db.close()
  }
  db.onversionchange=close
  async function transaction(mode,work) {
    check(!closed,'Профиль закрыт')
    const tx=db.transaction(names,mode)
    active.add(tx)
    const done=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error??Error('Запись отменена'))
    })
    const stores=Object.fromEntries(names.map(n=>[n,tx.objectStore(n)]))
    try {
      const result=await work(stores)
      await done
      check(!closed,'Профиль закрыт')
      return result
    } catch(e) {
      try {tx.abort()} catch {}
      await done.catch(()=>{})
      throw e
    } finally {active.delete(tx)}
  }
  async function meta(state) {
    const m=await read(state.get('meta'))
    check(m?.schema===3 && m.owner===owner && m.shopId===shopId &&
      m.device===device && m.timeZone===timeZone,'Лавка не подключена или формат изменился')
    return m
  }
  async function initialize(input) {
    const shop=structuredClone(input)
    validateOpening(shop,{owner,shopId})
    const openingHash=await digest(canonical(shop))
    return transaction('readwrite',async({state})=>{
      check(await read(state.count())===0,'Копия уже существует')
      state.add(shop,'opening')
      state.add(shop,'current')
      state.add({schema:3,openingHash,owner,shopId,device,timeZone,seq:0},'meta')
    })
  }
  function editDraft(id,lines,revision) {
    const normalized=draftLines(lines)
    return transaction('readwrite',async({state,draft,events})=>{
      await meta(state)
      const prev=await read(draft.get('cart'))
      check(id && (prev?.revision??0)===revision && (!prev || prev.id===id) &&
        !await read(events.index('id').getKey(id)),'Чек изменился')
      const cart={id,lines:normalized,revision:revision+1}
      if(normalized.length) {
        draft.put(cart,'cart')
        draft.delete('undo')
      } else {
        if(prev) draft.put(prev.lines,'undo')
        draft.delete('cart')
      }
      return normalized.length?cart:null
    })
  }
  function commit(input,expected) {
    const command=structuredClone(input)
    const {type,id,actor,at}=command
    check([id,actor,at].every(x=>typeof x==='string'&&x.trim()) &&
      command.owner===owner && command.shopId===shopId && command.device===device,'Чужая операция')
    const allowed={
      savePlan:['planId','productId','name','description','photo','amount','buy','sell','version','marked','automatic'],
      dismiss:['productId','planId','version'],undoDismiss:['original'],unmark:['selection'],
      edit:['productId','name','description','photo','target','sell'],correct:['productId','before','amount','buy','reason'],
      refundMany:['receiptId','items'],refund:['receiptId','lineId','paid','amount'],batchPlan:['items'],removeStock:['items'],hide:['items'],undoStock:['original'],
      sale:['revision','confirmZero'],plan:['productId','planId','automatic'],
      mark:['planId','version','marked'],accept:['selection'],clear:['selection']}
    check(Object.hasOwn(allowed,type) && Object.keys(command).every(k=>
      ['type','id','actor','at','owner','shopId','device',...allowed[type]].includes(k)),'Неверная команда')
    if(type==='mark') check(typeof command.marked==='boolean','Укажите состояние отметки')
    if(command.selection) command.selection=command.selection.map(({id,version})=>({id,version}))
    return transaction('readwrite',async({state,events,pending,draft})=>{
      const m=await meta(state)
      check(await read(events.count())===m.seq,'Обновление не завершено')
      const previous=await read(events.index('id').get(id))
      if(previous) {
        check(previous.request===canonical(command),'Конфликт ID')
        return previous
      }
      check(expected==null || expected===m.seq,'Лавка изменилась')
      const shop=await read(state.get('current'))
      check(shop?.schema===3,'Требуется восстановление')
      const seq=m.seq+1
      const event={...command,schema:3,seq,clock:seq,seen:{[device]:m.seq},
        day:calendar.format(new Date(at)),request:canonical(command)}
      if(type==='sale') {
        const cart=await read(draft.get('cart'))
        check(cart && cart.id===id && cart.revision===command.revision,'Чек изменился')
        // New writes require explicit confirmation of any rounded zero line.
        // Historical journals keep their original rules during replay.
        check(command.confirmZero===true||cart.lines.every(l=>total(l.amount,l.sell)>0n),'Подтвердите нулевую сумму')
        event.lines=cart.lines
        draft.delete('cart')
      }
      if(type==='hide') {
        const cart=await read(draft.get('cart'))
        check(!cart?.lines.some(l=>command.items.some(p=>p.id===l.productId)),'Товар находится в чеке')
      }
      const next=applyLocal(shop,event)
      if(type==='sale') event.receipt=next.receipts.at(-1)
      if(type==='accept') event.delivery=next.incoming.at(-1)
      events.add(event,seq)
      pending.add(seq,id)
      state.put(next,'current')
      state.put({...m,seq},'meta')
      return event
    })
  }
  async function inspect(repair=false) {
    // Web Crypto is asynchronous. Avoid holding an IDB transaction across digest().
    // The opening is immutable. Check it again inside the write transaction.
    let verified
    if(repair) {
      const start=await transaction('readonly',async({state})=>({
        meta:await meta(state),opening:await read(state.get('opening'))
      }))
      verified=canonical(start.opening)
      check(await digest(verified)===start.meta.openingHash,'Повреждён начальный снимок')
    }
    return transaction(repair?'readwrite':'readonly',async({state,events,draft,pending})=>{
      const m=await meta(state)
      let shop=await read(state.get('current'))
      if(repair) {
        const opening=await read(state.get('opening'))
        check(canonical(opening)===verified,'Снимок изменился')
        validateOpening(opening,{owner,shopId})
        const journal=await read(events.getAll())
        shop=replay(opening,journal,m.seq,device)
        pending.clear()
        for(const e of journal) pending.add(e.seq,e.id)
        state.put(shop,'current')
      }
      check(shop?.schema===3 && shop.owner===owner && shop.shopId===shopId &&
        await read(events.count())===m.seq,'Требуется восстановление')
      return {shop,undo:await read(draft.get('undo')),cart:await read(draft.get('cart')),pending:await read(pending.getAllKeys()),seq:m.seq}
    })
  }
  function shopping(value){
    return transaction(value?'readwrite':'readonly',async({state,draft})=>{
      await meta(state)
      if(value) draft.put(value,'shopping')
      else return read(draft.get('shopping'))
    })
  }
  async function archive(){
    return transaction('readonly',async({state,events,draft})=>{
      const m=await meta(state)
      const opening=await read(state.get('opening')),journal=await read(events.getAll())
      const verified=replay(opening,journal,m.seq,device)
      check(canonical(verified)===canonical(await read(state.get('current'))),'Требуется восстановление')
      const drafts={}
      for(const k of ['cart','undo','shopping']){
        const value=await read(draft.get(k))
        if(value!==undefined)drafts[k]=value
      }
      return {opening,journal,meta:m,drafts}
    })
  }
  async function importArchive({opening,journal,meta:m,drafts={}}){
    check(m.device===device && m.owner===owner && m.shopId===shopId && m.timeZone===timeZone &&
      m.schema===3 && m.openingHash===await digest(canonical(opening)),'Чужая или повреждённая копия')
    validateOpening(opening,{owner,shopId})
    const shop=replay(opening,journal,m.seq,device)
    const saved={}
    const ids=new Set(shop.products.map(p=>p.id))
    const verifiedLines=lines=>{
      const clean=draftLines(lines)
      check(clean.every(l=>ids.has(l.productId)),'Неверный чек')
      return clean
    }
    check(drafts&&typeof drafts==='object'&&!Array.isArray(drafts),'Неверный черновик')
    if(drafts.cart){
      const {id,revision,lines}=drafts.cart
      check(typeof id==='string'&&id&&Number.isSafeInteger(revision)&&revision>0&&!journal.some(e=>e.id===id),'Неверный чек')
      saved.cart={id,revision,lines:verifiedLines(lines)}
    }
    if(drafts.undo)saved.undo=verifiedLines(drafts.undo)
    if(drafts.shopping){
      const {draft:entry,edits}=drafts.shopping
      check(entry&&typeof entry==='object'&&!Array.isArray(entry)&&Array.isArray(edits)&&edits.every(x=>Array.isArray(x)&&x.length===2&&typeof x[0]==='string'&&x[1]&&typeof x[1]==='object'),'Неверный черновик закупки')
      const textFields=['name','description','photo','entered','a','b','s','productId']
      check(textFields.every(k=>entry[k]===undefined||typeof entry[k]==='string')&&
        (entry.new===undefined||typeof entry.new==='boolean')&&
        (!entry.typed||['a','b','s'].every(k=>entry.typed[k]===undefined||typeof entry.typed[k]==='string'))&&
        edits.every(([,v])=>['a','b','s'].every(k=>v[k]===undefined||typeof v[k]==='string')),'Неверный черновик закупки')
      saved.shopping={draft:entry,edits}
    }
    return transaction('readwrite',async({state,events,pending,draft})=>{
      check(await read(state.count())===0,'Восстановление доступно только в отдельной копии')
      state.add(opening,'opening')
      state.add(shop,'current')
      state.add(m,'meta')
      for(const e of journal){events.add(e,e.seq);pending.add(e.seq,e.id)}
      for(const [k,v] of Object.entries(saved))draft.add(v,k)
    })
  }
  return {initialize,editDraft,commit,inspect,shopping,archive,importArchive,close}
}
