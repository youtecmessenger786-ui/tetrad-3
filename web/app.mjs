import {systemLanguage} from './language.mjs'
import {norm,search,candidates} from './src/catalog.mjs'
import {seedDemo} from './src/demo.mjs'
import {available,suggest} from './src/photo-help.mjs'
import {price,qty,check,total} from './src/accounting.mjs'
import {list,review} from './src/purchases.mjs'
import {refundQuote} from './src/operations.mjs'
import {openLocal} from './src/storage.mjs'
import {compressImageFile} from './image.mjs'
import {matchProductsLocally,analyzeImageLocally} from './visualMatch.mjs'

const $=s=>document.querySelector(s),main=$('main'),dialog=$('dialog'),note=$('aside')
const errorText=message=>message
const locale=navigator.languages?.[0]||'ru'
const decimal=new Intl.NumberFormat(locale).format(1.1).includes(',')?',':'.'
const uuid=()=>crypto.randomUUID(),esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const num=(n,d=2)=>n==null?'':(n<0n?'-':'')+String(n<0n?-n:n).padStart(d+1,'0').replace(new RegExp('(.{'+d+'})$'),',$1').replace(/,?0+$/,'')
const pretty=(n,d=2)=>num(n,d).replace(',',decimal)
const q=n=>pretty(n,3),money=n=>n==null?'не указана':pretty(n)
const icons={report:'M4 20V10 M12 20V4 M20 20V14',goods:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',bag:'M4 8h16l2 13H2z M8 10V6a4 4 0 0 1 8 0v4',camera:'M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[k]+'"/></svg>'
let catalogLimit=60
let actions=[],busy=false,db,state,shop,lines,rows,profile,buying=false,selected=new Set(),query='',matches=null,draft={},timer
const btn=(label,fn,cls='',title='')=>'<button type="button" class="'+cls+'" '+(title?'aria-label="'+esc(title)+'"':'')+' data-act="'+(actions.push(fn)-1)+'">'+label+'</button>'
const row=(...cells)=>'<div class="row">'+cells.join('')+'</div>'
const input=(id,title,v='',numeric=true)=>'<input id="'+id+'" placeholder="'+title+'" aria-label="'+title+'" value="'+esc(v)+'" '+(numeric?'inputmode="decimal"':'')+'>'
const field=(...args)=>'<label>'+args[1]+input(...args)+'</label>'
const val=id=>$('#'+id).value.trim()
const photo=(s,cls='')=>typeof s==='string'&&/^data:image\/(?:jpeg|jpg|png|webp|gif|avif);base64,/i.test(s)
  ?'<img decoding="async" loading="lazy" class="'+cls+'" src="'+esc(s)+'" alt="">'
  :'<span class="placeholder '+cls+'">'+icon('bag')+'</span>'
document.addEventListener('error',e=>{
  if(e.target instanceof HTMLImageElement)e.target.outerHTML=photo(null,e.target.classList.contains('thumb')?'thumb':'')
},true)
const name=p=>esc(p.name||'Без названия')
let maxDigits=1
const productsById=new Map()
const product=id=>productsById.get(id)
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:profile.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const sum=(a,f)=>a.reduce((t,x)=>t+f(x),0n)
function toast(msg,undo,label='Вернуть'){
  clearTimeout(timer);note.hidden=false;note.textContent=msg
  if(undo) note.insertAdjacentHTML('beforeend',btn(label,undo))
  timer=setTimeout(()=>note.hidden=true,undo?7500:2800)
}
function modal(title,html){
  dialog.className=''
  dialog.setAttribute('aria-label',title)
  dialog.innerHTML=row('<h2 class="wide">'+title+'</h2>',btn('×',()=>dialog.close(),'icon','Закрыть'))+html+'<div id="err" role="alert"></div>'
  if(!dialog.open){history.pushState({layer:'modal'},'');dialog.showModal()}
  dialog.scrollTop=0
}
dialog.addEventListener('close',()=>{
  if(!dialog.open&&history.state?.layer==='modal')history.back()
})
window.addEventListener('popstate',()=>{
  if(dialog.open){
    if(dialog.classList.contains('day38')){
      history.pushState({layer:'modal'},'')
      report()
    }else dialog.close()
  }
})
if(history.state?.layer==='modal')history.replaceState(null,'')
function ask(title,body,action,fn){
  modal(title,body+btn(action,fn,'go')+btn('Отмена',()=>dialog.close()))
}
async function run(fn){
  if(busy||!fn)return
  busy=true
  try{await fn()}catch(e){
    const msg=e.name==='QuotaExceededError'?'Не сохранено. Освободите место':errorText(e.message)
    if(dialog.open)$('#err').textContent=msg
    else {
      clearTimeout(timer)
      note.hidden=false;note.textContent=msg
      note.insertAdjacentHTML('beforeend',btn('Закрыть',()=>note.hidden=true))
    }
  }finally{busy=false}
}
document.onclick=e=>{if(e.target===dialog){
  const box=dialog.getBoundingClientRect()
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)return dialog.close()
}const b=e.target.closest('[data-act]');if(b)run(actions[b.dataset.act])}
async function load(verify=false){
  state=await db.inspect(verify);shop=state.shop;productsById.clear();maxDigits=1
  for(const p of shop.products){
    productsById.set(p.id,p)
    maxDigits=Math.max(maxDigits,String((p.sell??0n)/100n).length)
  }
  check(Boolean(shop.demo)===demoMode(),'Данные другой лавки');lines=state.cart?.lines??[]
  rows=list(shop,today())
  for(const id of edits.keys())if(!rows.some(r=>rid(r)===id))edits.delete(id)
  dialog.close();draw()
}
async function commit(type,data,id=uuid()){
  const {actor,device,owner,shopId}=profile
  check(Boolean(shop.demo)===demoMode(),'Лавка изменилась. Откройте её снова.')
  try{
    await db.commit({id,actor,device,owner,shopId,type,at:new Date().toISOString(),...data},state.seq)
  }catch(e){
    if(e.message==='Лавка изменилась'){await load();throw Error('Данные обновились. Проверьте изменения ещё раз.')}
    if(e.name==='QuotaExceededError' && type==='sale')throw Error('Чек не сохранён. Освободите место.')
    throw e
  }
  selected.clear();await load();return id
}
async function starter(){
  const img=new Image();img.src='./products.webp';await img.decode()
  const c=document.createElement('canvas');c.width=c.height=300
  return ['Молоко 3,2% · 1 л','Лепёшка тандырная','Сок яблочный · 1 л','Шоколад молочный','Вода горная · 0,5 л','Печенье овсяное','Кефир · 1 л','Чай чёрный · 100 г','Батон нарезной'].map((name,i)=>{
    c.getContext('2d').drawImage(img,i%4*300,Math.floor(i/4)*300,300,300,0,0,300,300)
    const balance=qty([2,3,1,10,22,3,50,12,9][i]),sell=price([12,4,16,14,4.9,9,11,18.9,6][i]),lastBuy=sell*3n/4n
    return {name,id:uuid(),photo:c.toDataURL('image/webp',.8),balance,sell,lastBuy,value:total(balance,lastBuy),target:qty(10)}
  })
}
const key='tetrad04.profile',demoKey='tetrad06.demo',modeKey='tetrad06.mode'
const demoMode=()=>Boolean(profile?.demo)
const ownExists=()=>!!localStorage.getItem(key)
function makeProfile(demo,actor){
  return {actor,owner:(demo?'demo:':'')+uuid(),shopId:uuid(),device:uuid(),demo,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}
}
async function newProfile(demo){
  const slot=demo?demoKey:key
  if(localStorage.getItem(slot))return JSON.parse(localStorage.getItem(slot))
  const p=makeProfile(demo,demo?'Мадина':'Продавец')
  const next=await openLocal(p)
  try{
    if(demo)await seedDemo(next,p,await starter(),uuid)
    else await next.initialize({schema:3,owner:p.owner,shopId:p.shopId,products:[],plans:[],history:[],issues:[],unknownCosts:0})
    await next.inspect(true)
    if(!localStorage.getItem(slot))localStorage.setItem(slot,JSON.stringify(p))
    return JSON.parse(localStorage.getItem(slot))
  }finally{next.close()}
}
async function switchShop(demo){
  const next=await newProfile(demo)
  check(Boolean(next.demo)===demo,'Не удалось открыть выбранную лавку')
  localStorage.setItem(modeKey,demo?'demo':'own')
  lookup++
  db?.close()
  location.reload()
}
async function separateEmpty(){
  const old=localStorage.getItem(key)
  check(old&&!localStorage.getItem(key+'.previous'),'Предыдущая лавка уже сохранена')
  const next=makeProfile(false,'Продавец')
  const target=await openLocal(next)
  try{
    await target.initialize({schema:3,owner:next.owner,shopId:next.shopId,products:[],plans:[],history:[],issues:[],unknownCosts:0})
    await target.inspect(true)
    check(localStorage.getItem(key)===old,'Лавка изменилась')
    localStorage.setItem(key+'.previous',old)
    localStorage.setItem(key,JSON.stringify(next))
    localStorage.setItem(modeKey,'own')
    location.reload()
  }finally{target.close()}
}
function startOwn(){
  ask('Своя лавка','<p>Учебные товары и чеки останутся отдельно. Вернуться к примеру можно через меню.</p><p>Записи хранятся только в этом браузере. При потере телефона или очистке данных они могут пропасть. Сохраняйте копию через меню.</p><p>Google Drive пока не подключён.</p>','Начать с закупки',()=>switchShop(false))
}
function shopSwitch(){
  return demoMode()?btn(ownExists()?'В мою лавку →':'Начать свою лавку →',()=>ownExists()?switchShop(false):startOwn(),'switch'):btn('Попробовать на примере',()=>switchShop(true),'on')
}
function intro(){
  main.innerHTML='<section class="intro"><h2>Sellp</h2><p>Не получилось загрузить пример. Свою лавку можно открыть отдельно.</p>'+btn('Открыть пример ещё раз',()=>switchShop(true),'go')+btn('Моя лавка',()=>switchShop(false),'on')+btn('Открыть копию',restoreFile)+'</section>'
}
async function cart(next){
  await db.editDraft(state.cart?.id??uuid(),next,state.cart?.revision??0)
  await load()
}
const line=p=>lines.find(l=>l.productId===p.id)
async function change(p,amount){
  if(amount&&p.sell==null)return ask('Укажите цену продажи',name(p)+field('firstPrice','Цена продажи'),'Сохранить и добавить',async()=>{
    const sell=price(val('firstPrice'))
    check(sell!==null,'Нужна цена продажи')
    await commit('edit',{productId:p.id,name:p.name,description:p.description,photo:p.photo,target:p.target,sell})
    await change(product(p.id),amount)
  })
  check(amount>=0n && amount<=p.balance,'В наличии '+q(p.balance))
  const next=lines.filter(x=>x.productId!==p.id)
  if(amount)next.push({productId:p.id,amount,sell:p.sell})
  const reviewing=dialog.open&&dialog.classList.contains('receipt')
  await cart(next)
  if(reviewing&&lines.length)receipt()
}
function quantity(p){
  ask(name(p),'<p>В наличии '+q(p.balance)+' · ещё можно добавить '+q(p.balance>(line(p)?.amount??0n)?p.balance-(line(p)?.amount??0n):0n)+'</p>'+field('amount','Количество',q(line(p)?.amount>p.balance?p.balance:line(p)?.amount??p.balance)),'Применить',()=>change(p,qty(val('amount'))))
  $('#amount').select()
}
function step(p){
  const a=line(p)?.amount??0n
  return '<div class="row step">'+btn('−',()=>change(p,a>1000n?a-1000n:0n),'','Уменьшить количество '+p.name)+btn(q(a),()=>quantity(p),'wide')+btn('+',()=>a+1000n>p.balance?quantity(p):change(p,a+1000n),'','Добавить ещё '+p.name)+'</div>'
}
const due=()=>sum(lines,l=>total(l.amount,l.sell))
function receipt(){
  modal('Текущий чек',lines.map(l=>{
    const p=product(l.productId)
    return '<section>'+row('<b>'+name(p)+' · '+money(l.sell)+'</b>',btn('×',()=>change(p,0n),'icon','Убрать из чека '+p.name))+row('<div class="wide">'+step(p)+'</div>','<b>'+money(total(l.amount,l.sell))+'</b>')+(l.amount>p.balance?btn('Доступно '+q(p.balance)+' · исправить',()=>quantity(p),'danger'):l.sell!==p.sell?btn('Цена '+money(l.sell)+' → '+money(p.sell)+' · обновить',()=>change(p,l.amount),'on'):'')+'</section>'
  }).join('')+pair('Итого',money(due()))+btn('Продать · '+money(due()),()=>sell(),'go'))
  dialog.className='receipt'
}
async function sell(zero=false){
  const free=lines.filter(l=>total(l.amount,l.sell)===0n)
  if(!zero&&free.length)return ask('Товары с нулевой суммой',free.map(l=>'<p>'+name(product(l.productId))+' · '+q(l.amount)+' × '+money(l.sell)+' = 0</p>').join('')+'<p>Передать эти товары бесплатно?</p>','Подтвердить',()=>sell(true))
  const amount=due()
  const changed=lines.filter(l=>{const p=product(l.productId);return p.sell!==l.sell||p.balance<l.amount})
  if(changed.length)return receipt()
  const saleId=state.cart.id
  try{await commit('sale',{revision:state.cart.revision,confirmZero:zero},saleId)}
  catch(err){
    await load(true)
    if(!receipts().some(x=>x.id===saleId)){
      if(state.cart?.id!==saleId)throw err
      return ask('Чек не сохранён','<p>'+esc(errorText(err.message))+'</p>','Повторить',()=>sell(false))
    }
  }
  query='';matches=null;draw();toast('Чек сохранён · '+money(amount))
}
function toggle(p){
  if(selected.has(p.id))selected.delete(p.id);else selected.add(p.id)
  draw()
}
function card(p){
  const a=line(p)?.amount??0n
  const add=()=>selected.size?toggle(p):p.balance<=0n?details(p):a+1000n>p.balance?quantity(p):change(p,a+1000n)
  const badge=p.sell==null?'Цена':String(p.sell/100n)+'<sup>'+decimal+String(p.sell%100n).padStart(2,'0')+'</sup>'
  const low=p.balance<=0n||p.balance*10n<p.target*3n
  const stock=p.balance>0n?q(p.balance):p.balance<0n?'−'+q(-p.balance):'Нет'
  const label=p.name||'Товар'
  const counter=a&&!selected.size?'<div class="qty38 step">'+
    btn('−',()=>change(p,a>1000n?a-1000n:0n),'','Убрать одну из чека '+label)+
    btn(q(a),()=>quantity(p),'','В чеке '+q(a)+' · '+label)+'</div>':''
  const image=photo(p.photo)+(selected.has(p.id)?'<em>✓</em>':'')+
    '<strong class="saleTag'+(p.sell>=10000000n?' long':'')+'">'+badge+'</strong>'
  return '<article data-id="'+esc(p.id)+'" class="card38 '+(p.balance<=0n?'empty-stock ':'')+(selected.has(p.id)||a?'chosen':'')+'">'+
    btn(image,add,'pic',(selected.size?'Выбрать ':p.balance>0n?'Добавить в чек ':'Сведения · ')+label)+
    btn('<span class="title">'+name(p)+'</span>',()=>selected.size?toggle(p):details(p),'name','Сведения о '+label)+
    '<div class="inventory38"><b class="'+(low||!p.balance?'low':'')+'" aria-label="На складе '+stock+'">'+stock+'</b>'+counter+'</div></article>'
}
function capture(fn){
  const f=document.createElement('input');f.type='file';f.accept='image/*'
  f.hidden=true
  const parent=dialog.open?dialog:document.body
  parent.querySelector('input[data-capture]')?.remove()
  f.dataset.capture=''
  parent.append(f)
  f.oncancel=()=>f.remove()
  f.onchange=()=>{
    const file=f.files[0]
    f.remove()
    if(file)run(async()=>fn((await compressImageFile(file)).dataUrl))
  }
  f.click()
}
function correctButton(p){
  return btn('Исправить остаток · '+q(p.balance),()=>correctStock(p))
}
function correctStock(p){
  return ask('Пересчёт','<p>Было '+q(p.balance)+'</p>'+field('fact','По факту',q(p.balance))+field('cost','Цена добавленных единиц')+field('reason','Причина (по желанию)','',false),'Записать разницу',()=>{
    const amount=qty(val('fact'))
    const data={productId:p.id,before:p.balance,amount,buy:amount>p.balance?price(val('cost')):null,reason:val('reason')}
    if(amount>p.balance&&data.buy==null)return ask('Стоимость неизвестна','<p>После добавления прибыль по этому товару будет неполной.</p>','Продолжить',()=>commit('correct',data))
    return commit('correct',data)
  })
}
function details(p){
  const {id:productId}=p
  let image=p.photo
  const related=p.balance<=0n?alternatives(p):[]
  modal(name(p),'<p>Остаток · '+q(p.balance)+' &nbsp; Продажа · '+money(p.sell)+'</p>'+row(btn(photo(image),()=>capture(s=>{image=s;$('#img button').innerHTML=photo(s);dialog.querySelector('details').open=true}),'icon'),' <small>'+(p.lastBuyAt?'Последняя закупка · '+money(p.lastBuy)+' · '+new Date(p.lastBuyAt).toLocaleDateString(locale,{timeZone:profile.timeZone}):'Ещё не закупали · цена '+money(p.lastBuy))+'</small>').replace('class="row"','id="img" class="row"')+
    (p.description?'<p>'+esc(p.description)+'</p>':'')+
    (related.length?'<h3>Похожие в наличии</h3>'+related.map(x=>btn('<span class="match">'+photo(x.photo)+'<span>'+name(x)+' · '+money(x.sell)+'</span></span>',()=>details(x))).join(''):'')+
    (p.balance<=0n?btn('Открыть в закупках',async()=>{await send([p]);tab(true)},'go'):'')+'<details><summary>Изменить товар</summary>'+field('title','Название',p.name,false)+field('desc','Описание',p.description,false)+row(field('price','Цена продажи',pretty(p.sell)),field('target','Запас',q(p.target)))+
    btn('Сохранить',()=>commit('edit',{productId,name:val('title'),photo:image,description:val('desc'),target:qty(val('target')),sell:price(val('price'))}),'go')+
    correctButton(p)+'</details>'+
    (p.balance>0n?btn('В закупки',()=>send([p]),'on'):'')+(!lines.length?btn('Выбрать товар',()=>{dialog.close();toggle(p)}):''))
}
function alternatives(p){
  const words=norm(p.name).match(/\p{L}{3,}/gu)||[]
  return visible().filter(x=>x.balance>0n&&x.id!==p.id&&words.some(w=>norm(x.name).includes(w))).slice(0,4)
}
async function send(items){
  await commit('batchPlan',{items:items.map(p=>({id:p.id,planId:uuid()}))});toast('В списке закупок',()=>tab(true),'Открыть')
}
function batch(hide){
  const chosen=[...selected].map(product)
  const blocked=chosen.filter(p=>hide?(p.balance||line(p)||shop.plans.some(x=>x.productId===p.id)):p.balance<=0n)
  if(blocked.length)return modal('Проверьте выбор','<p>'+(hide?'Есть остаток, открытый чек или закупка':'Нет положительного остатка')+'</p>'+blocked.map(p=>'<p>'+name(p)+'</p>').join(''))
  ask(hide?'Удалить пустые карточки?':'Снять весь остаток?',chosen.map(p=>'<p>'+name(p)+' · '+q(p.balance)+'</p>').join(''),hide?'Удалить':'Снять',async()=>{
    const original=await commit(hide?'hide':'removeStock',{items:chosen.map(({id,balance})=>({id,balance}))})
    if(!hide)toast('Снято со склада',()=>commit('undoStock',{original}))
  })
}
const visible=()=>shop.products.filter(p=>!p.hidden)
function found(s){
  if(matches)return matches.map(x=>product(x.productId)).filter(p=>p&&!p.hidden)
  return search(visible(),s)
}
function updateResults(html){
  const root=$('#results')
  for(const el of root.querySelectorAll('[data-act]'))actions[Number(el.dataset.act)]=undefined
  root.innerHTML=html
}
function results(){
  const s=buying?draft.name||'':query
  if(buying&&!s&&!matches&&!draft.productId)return ''
  const all=found(s)
  if(!s&&!matches)all.sort((a,b)=>Number(b.balance<=0n)-Number(a.balance<=0n))
  if(!buying){
    const grid=items=>'<div class="grid">'+items.slice(0,catalogLimit).map(card).join('')+'</div>'+(items.length>catalogLimit?btn('Ещё товары · '+(items.length-catalogLimit),()=>{catalogLimit+=60;draw()},'on moreProducts'):'')
    if(!visible().length)return '<section class="empty">'+icon('bag')+'<h3>'+(rows.length?'Осталось принять товар':'Что вы продаёте?')+'</h3><p>'+(rows.length?'В закупках отметьте «Купил?» и нажмите «На склад».':'Добавьте первый товар через закупки.')+'</p>'+btn(rows.length?'Перейти в закупки':'Добавить первый товар',()=>tab(true),'go')+'</section>'
    if(!all.length)return matches?'<p>Совпадений нет</p>'+btn('Снять ещё раз',searchPhoto,'on'):'<p>Ничего не найдено</p>'
    const similar=(s||matches)&&all.every(p=>p.balance<=0n)?visible().filter(p=>p.balance>0n&&all.some(a=>norm(a.name).split(' ').some(w=>w.length>=3&&norm(p.name).includes(w)))):[]
    return (matches?(matches[0]?.confidence==='low'?'<p>Возможные совпадения. Проверьте упаковку.</p>':'<p>Похожие по фото</p>'):'')+grid(all)+(similar.length?'<h3>Похожие в наличии</h3>'+grid(similar):'')
  }
  if(draft.productId)return btn('Выбран товар · Создать новый',()=>{matches=null;draft={name:draft.entered??draft.name,description:draft.description,photo:draft.photo,typed:draft.typed,...draft.typed,new:true};persist();draw()},'on')
  if(matches&&!all.length)return '<p>Совпадений нет. Можно добавить новый товар.</p>'
  if(draft.new||!s&&!matches)return ''
  return (matches?.[0]?.confidence==='low'?'<p>Возможные совпадения. Проверьте упаковку.</p>':matches?'<p>Похожие по фото</p>':'')+all.slice(0,4).map(p=>btn('<span class="match">'+photo(p.photo)+'<span>'+name(p)+'<small>Осталось '+q(p.balance)+(p.target>0n?' · до '+q(p.target):'')+' · продажа '+money(p.sell)+' · закупка '+money(p.lastBuy)+(p.lastBuyAt?' от '+new Date(p.lastBuyAt).toLocaleDateString(locale,{timeZone:profile.timeZone}):'')+'</small></span></span>',()=>{
    const r=rows.find(x=>x.productId===p.id)
    draft={...draft,entered:draft.name||'',name:p.name,productId:p.id,a:q(r?.amount??(p.target>p.balance?p.target-p.balance:null)),b:pretty(r?.buy??p.lastBuy),s:pretty(r?.sell??p.sell),...draft.typed}
    persist()
    draw()
  })).join('')
}
const edits=new Map()
function updateDraftStatus(){
  const el=$('#draft-status')
  if(el)el.hidden=!draftWriteFailed
}
function persist(){
  pendingWrites++
  return db.shopping({draft:structuredClone(draft),edits:[...edits]}).then(()=>{draftWriteFailed=false;updateDraftStatus();return true},()=>{
    draftWriteFailed=true
    updateDraftStatus()
    return false
  }).finally(()=>pendingWrites--)
}
const rid=r=>r.productId||r.id
function values(r){
  const p=product(r.productId)
  return edits.get(rid(r))??{a:q(r.amount),b:pretty(r.id?r.buy:p?.lastBuy),s:pretty(r.sell??p?.sell)}
}
function numbers(v,i){
  return input('a'+i,'Кол-во',v.a)+input('b'+i,'Закуп',v.b)+input('s'+i,'Продажа',v.s)
}
async function save(r,v,marked,info={},fresh=false){
  const p=product(r.productId),amount=v.a?qty(v.a):null
  check(!marked||amount>0n,'Укажите количество')
  await commit('savePlan',{planId:r.id||uuid(),productId:r.productId??null,version:r.version??0,
    name:(info.name??p?.name??r.name??'').trim()||((info.photo??p?.photo??r.photo)?'Фото товара':''),photo:info.photo??p?.photo??r.photo??'',description:info.description??p?.description??r.description??'',
    amount,buy:price(v.b),sell:price(v.s),marked,automatic:fresh?false:r.automatic??!!p})
  edits.delete(rid(r))
  if(fresh){draft={};matches=null;await persist();draw();main.querySelector('section:last-of-type')?.scrollIntoView({block:'nearest'});return toast('Добавлено. Если уже купили, нажмите «Купил?»')}
  await persist()
  draw()
}
function addPlan(){
  const r=rows.find(x=>draft.productId&&x.productId===draft.productId)||{productId:draft.productId}
  if(!draft.productId&&!draft.new&&draft.name?.trim()){
    const existing=rows.find(row=>!row.productId&&norm(row.name)===norm(draft.name))
    if(existing)return modal('Уже есть в закупках','<p>'+name(existing)+'</p>'+btn('Открыть строку',()=>{
      const old=values(existing)
      const proposed=Object.fromEntries(['a','b','s'].map(k=>[k,draft[k]?.trim()?draft[k]:old[k]]))
      planInfo(existing,true,proposed)
    },'go')+btn('Создать отдельный товар',()=>{draft.new=true;dialog.close();return addPlan()})+btn('Отмена',()=>dialog.close()))
  }
  if(!draft.new&&!draft.productId&&draft.name?.trim()&&visible().some(p=>norm(p.name)===norm(draft.name)))
    return ask('Есть товар с таким названием','<p>Выберите знакомый товар из подсказок или создайте отдельную карточку.</p>','Создать новый',()=>{draft.new=true;dialog.close();return addPlan()})
  check(!edits.has(rid(r)),'Сначала сохраните изменения строки')
  if(r.id&&draft.productId){
    const previous=values(r)
    const proposed=Object.fromEntries(['a','b','s'].map(k=>[k,draft[k]?.trim()?draft[k]:previous[k]]))
    if(['a','b','s'].some(k=>proposed[k]!==previous[k]))return ask('Обновить строку закупки?', '<p>'+name(r)+'</p>'+pair('Количество',esc(previous.a||'—')+' → '+esc(proposed.a||'—'))+pair('Закуп',esc(previous.b||'—')+' → '+esc(proposed.b||'—'))+pair('Продажа',esc(previous.s||'—')+' → '+esc(proposed.s||'—')),'Обновить',()=>save(r,proposed,!!r.marked,{},true))
    return save(r,proposed,!!r.marked,{},true)
  }
  return save(r,draft,!!r.marked,draft.productId?{}:draft,true)
}
function planInfo(r,fresh=false,initial=values(r)){
  const p=product(r.productId)??r
  let s=p.photo
  async function enablePhotoHint(){
    const target=$('#hintProduct')
    if(!target)return
    target.replaceChildren()
    const source=s
    if(!source||!await available()||source!==s||!target.isConnected)return
    target.innerHTML=btn('✨',async()=>{
      target.textContent='Смотрим на упаковку…'
      let answer
      try{
        const img=new Image();img.src=source;await img.decode()
        answer=await suggest(img)
      }catch{
        if(target.isConnected&&s===source)target.textContent='Не удалось распознать. Введите название вручную.'
        return
      }
      if(!target.isConnected||s!==source)return
      target.innerHTML='<p>'+esc(answer.name)+' · '+esc(answer.description)+'</p>'+btn('Применить',()=>{
        $('#title').value=answer.name;$('#desc').value=answer.description;target.innerHTML=''
      },'on')
    },'icon','Предложить название по фото')
  }
  ask('Товар',row(btn(photo(s),()=>capture(data=>{s=data;$('#preview').innerHTML=photo(s);enablePhotoHint()}),'icon').replace('<button','<button id="preview"'),'<small>'+(r.productId?'Остаток '+q(p.balance)+' · '+(p.lastBuyAt?'Закупка '+new Date(p.lastBuyAt).toLocaleDateString(locale,{timeZone:profile.timeZone})+' · '+money(p.lastBuy):'Ещё не закупали'):'Новый товар')+'</small>')+
    '<div id="hintProduct"></div>'+field('title','Название',p.name,false)+field('desc','Описание',p.description,false)+row(numbers(initial,'x'))+(r.productId?correctButton(p):''),'Сохранить',()=>save(r,{a:val('ax'),b:val('bx'),s:val('sx')},!!r.marked,{name:val('title'),description:val('desc'),photo:s},fresh))
  enablePhotoHint()
}
function dismiss(r){
  const act=async()=>{
    const original=await commit('dismiss',{productId:r.productId??null,planId:r.id??null,version:r.version??0})
    edits.delete(rid(r));await persist();toast(r.rank<2?'До завтра':'Убрано из списка',()=>commit('undoDismiss',{original}))
  }
  if(r.marked||!r.productId)return ask('Убрать из закупок?',name(r)+(r.marked?'<p>Отметка будет снята.</p>':'')+(!r.productId?'<p>Запись и фото будут удалены.</p>':''),'Убрать',act)
  return act()
}
function planRow(r,i){
  const p=product(r.productId)
  const stock=(p?(p.balance<0n?'Недостача '+q(-p.balance):!p.balance?'Нет':(r.rank===1?'Мало · ':'Осталось ')+q(p.balance))+(p.target>0n?' · до '+q(p.target):'')+' · закуп '+money(p.lastBuy):'Новый товар')
  return '<section class="'+(r.marked?'on':'')+'">'+row(btn(photo(p?p.photo:r.photo,'thumb'),()=>planInfo(r),'icon thumbEdit','Фото и сведения'),btn('<b>'+name(r)+'</b><small>'+stock+'</small>',()=>p?correctStock(p):planInfo(r),'wide stockEdit',p?'Исправить остаток · '+p.name:'Сведения о '+r.name),btn('ⓘ',()=>planInfo(r),'icon','Изменить'),btn('×',()=>dismiss(r),'icon','Убрать'))+
    row(numbers(values(r),i),btn(r.marked?'✓ Купил':'Купил?',()=>save(r,values(r),!r.marked),r.marked?'go':'on'))+
    '<div id="save'+i+'" '+(edits.has(rid(r))?'':'hidden')+'>'+row(btn('Сохранить изменения',()=>save(r,values(r),!!r.marked),'on'),btn('Отменить изменения',async()=>{edits.delete(rid(r));await persist();draw()}))+'</div></section>'
}

const marked=()=>shop.plans.filter(r=>r.marked)
const unmark=()=>commit('unmark',{selection:review(shop)})
const manual=()=>shop.plans.filter(r=>!r.marked&&!r.automatic)
function manage(){
  const m=manual()
  modal('Список закупок',btn('Общее меню',menu)+(marked().length?btn('Снять все отметки',unmark):'<button disabled>Снять все отметки</button>')+(m.length?btn('Убрать добавленные вручную',()=>ask('Убрать из списка?',m.map(r=>'<p>'+name(r)+'</p>').join(''),'Убрать',()=>commit('clear',{selection:m.map(({id,version})=>({id,version}))})),'danger'):''))
  dialog.className='buyMenu38'
  const rect=main.querySelector('header .more').getBoundingClientRect()
  dialog.style.setProperty('--menu-y',rect.bottom+4+'px')
  dialog.style.setProperty('--menu-x',Math.max(8,innerWidth-rect.right)+'px')
}
function incoming(confirm=false){
  const m=marked(),missing=m.some(r=>r.buy==null),cost=sum(m,r=>total(r.amount,r.buy)??0n)
  check(!m.some(r=>edits.has(rid(r))),'Сохраните изменения в отмеченных строках')
  const unpriced=m.filter(r=>r.sell==null&&product(r.productId)?.sell==null)
  if(!confirm||missing||unpriced.length)return ask('Куплено · '+m.length,(unpriced.length?'<p>Без цены продажи · '+unpriced.map(name).join(', ')+'. Укажите её в списке или при первой продаже.</p>':'')+m.map(r=>'<section>'+name(r)+'<p>'+q(r.amount)+' × '+money(r.buy)+' = '+money(total(r.amount,r.buy))+'</p></section>').join('')+'<p>'+(missing?'Сумма неполная':'Итого')+' · '+money(cost)+'</p>',missing?'Принять без полной стоимости':'На склад',accept)
  return accept()
}
async function accept(){
  await commit('accept',{selection:review(shop)});toast('Товар на витрине',()=>tab(false),'К товарам')
}
function tab(next){
  lookup++;catalogLimit=60;buying=next;selected.clear();matches=null;query='';draw();scrollTo(0,0)
}
async function clearReceipt(){
  const saved=lines.map(l=>({...l}))
  await cart([])
  toast('Чек очищен',()=>cart(saved))
}
function panel(){
  if(selected.size)return row(btn('×',()=>{selected.clear();draw()},'icon'),'<b>Выбрано · '+selected.size+'</b>',btn('В закупки',()=>send([...selected].map(product)),'go'))
  if(buying)return marked().length?row(btn('×',unmark,'icon','Снять отметки'),btn('<small>Куплено · '+marked().length+'</small><b>'+(marked().some(r=>r.buy==null)?'Не все цены':money(sum(marked(),r=>total(r.amount,r.buy))))+'</b>',()=>incoming(),'total'),btn('На склад',()=>incoming(true),'go')):''
  if(!lines.length)return ''
  return lines.length?'<div class="dock38">'+row(btn('×',clearReceipt,'icon','Отменить набор'),btn('<small>Открыть чек</small><b>'+money(due())+'</b>',receipt,'total'),btn('Продать',()=>sell(),'go'))+'</div>':''
}
let lookup=0,listingDay
let pendingWrites=0,draftWriteFailed=false
function refreshLanguage(){
  if(document.hidden||pendingWrites||draftWriteFailed||!shop||busy||dialog.open||selected.size||query||matches||document.activeElement?.matches('input,textarea'))return
  if(document.documentElement.lang===systemLanguage())return
  if(buying)sessionStorage.setItem('sellp.tab',profile.shopId)
  location.reload()
}
window.addEventListener('languagechange',refreshLanguage)
document.addEventListener('visibilitychange',refreshLanguage)
dialog.addEventListener('close',()=>setTimeout(refreshLanguage,100))
setInterval(refreshLanguage,5000)
function refreshDay(){
  if(!shop||busy||dialog.open||listingDay===today()||document.activeElement?.matches('input,textarea'))return
  rows=list(shop,today());draw()
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDay()})
setInterval(refreshDay,30000)
function viewPhoto(){
  modal('Фото товара','<div class="largePhoto">'+photo(draft.photo)+'</div>'+
    btn('Сверить со складом',()=>{dialog.close();return comparePhoto(draft.photo,++lookup)},'go')+
    (!draft.productId?btn('Предложить название по фото',()=>{dialog.close();return helpPhoto()},'on'):'')+
    btn('Заменить фото',()=>{dialog.close();searchPhoto()})+
    btn('Убрать фото',async()=>{++lookup;delete draft.photo;matches=null;await persist();dialog.close();draw()}))
}
function searchPhoto(){
  const current=++lookup
  capture(async s=>{
    if(current!==lookup)return
    if(buying){
      if(draft.productId)draft={name:draft.entered,description:draft.description,...draft.typed,typed:draft.typed}
      draft.photo=s;delete draft.new;matches=null;hasModel=false
      await persist()
      const supported=await available()
      if(current!==lookup)return
      hasModel=supported;draw()
    }
    await comparePhoto(s,current)
  })
}
async function comparePhoto(s,current){
    if(buying&&draft.productId){
      draft={name:draft.entered,description:draft.description,photo:s,...draft.typed,typed:draft.typed}
      await persist()
      if(current!==lookup)return
      draw()
    }
    $('#results').textContent='Ищем похожие товары…'
    try{
      const response=await matchProductsLocally(s,visible().map(p=>({...p,imageDataUrl:p.photo,aiDescription:p.description})))
      if(current===lookup){matches=candidates(response.matches);if(!buying)query='';draw()}
    }catch{
      if(current===lookup){draw();toast('Фото не удалось сравнить. Доступен ввод вручную.')}
    }
}
function hint(){
  if(selected.size)return ''
  if(buying){
    if(marked().length)return '<p class="hint">Проверьте количество и нажмите «На склад».</p>'
    if(!rows.length)return '<p class="hint">Введите название, количество и цены. Нажмите «+».</p>'
    if(!shop.incoming?.length||demoMode())return '<p class="hint">Уже купили? Проверьте цены и отметьте «Купил?».</p>'
    return ''
  }
  if(!visible().length||query||matches)return ''
  if(demoMode()||!shop.receipts?.length)return '<p class="hint">Фото · +1 в чек. Название · сведения.</p>'
  return ''
}
function switchBar(){
  if(demoMode())return '<div class="mode"><b>Учебная лавка</b>'+shopSwitch()+'</div>'
  if(!localStorage.getItem('tetrad06.seen.'+profile.shopId))
    return '<div class="mode"><b>Моя лавка</b>'+shopSwitch()+btn('×',()=>{localStorage.setItem('tetrad06.seen.'+profile.shopId,'1');draw()},'icon','Скрыть подсказку')+'</div>'
  return ''
}
async function helpPhoto(){
  const source=draft.photo
  if(!source)return
  const task=++lookup
  $('#results').textContent='Смотрим на упаковку…'
  try{
    const photo=new Image();photo.src=source;await photo.decode()
    let option
    if(await available())option=await suggest(photo)
    else {
      const analysis=await analyzeImageLocally(photo)
      option={name:analysis.textSnippets[0]?.slice(0,90)||draft.name||'',description:analysis.summary}
    }
    if(task!==lookup||draft.photo!==source)return
    updateResults(results())
    ask('Подходит?','<b>'+esc(option.name||'Введите название вручную')+'</b><p>'+esc(option.description)+'</p>','Применить',async()=>{
      draft.name=option.name||draft.name;draft.description=option.description;matches=null
      await persist();dialog.close();draw()
    })
  }catch{
    if(task===lookup){updateResults(results());toast('Не удалось распознать. Введите название вручную.')}
  }
}
let hasModel=false
function draw(){
  listingDay=today();rows=list(shop,listingDay);actions=[];note.hidden=true
  main.style.setProperty('--cols',localStorage.getItem('tetrad04.cols')||3)
  const camera=btn(buying&&draft.photo?photo(draft.photo):icon('camera'),buying&&draft.photo?viewPhoto:searchPhoto,'icon',buying&&draft.photo?'Проверить фото':'Поиск по фото')
  const clear=btn('×',async()=>{
    const old=structuredClone(draft)
    lookup++;catalogLimit=60;matches=null;query=''
    if(buying){draft={};if(!await persist()){draft=old;return}}
    draw()
    if(buying&&Object.values(old).some(Boolean))toast('Ввод очищен',async()=>{if(Object.values(draft).some(Boolean))return toast('Сначала завершите новый ввод');draft=old;await persist();draw()})
  },'icon','Очистить поиск')
  const dots=btn('•••',buying?manage:menu,'icon more',buying?'Меню закупок':'Меню')
  const reset='<span id="reset" class="icon">'+clear+'</span>'
  const find='<div class="row find38">'+(buying?'':reset)+input('search',buying?'Найти или добавить товар':'Найти товар',buying?draft.name:query,false)+camera+(buying?reset:'')+'</div>'
  const head=selected.size?row(btn('×',()=>{selected.clear();draw()},'icon','Отменить выбор'),'<b>'+selected.size+'</b>',btn('Снять',()=>batch(false)),btn('Удалить',()=>batch(true),'danger')):
    row(btn(icon('report'),report,'icon','Отчёт'),find,dots)+(buying?'<div class="compose38">'+row(numbers(draft,'d'),btn('+',addPlan,'go icon','Добавить'))+(draft.photo?row(btn('Сверить со складом',()=>comparePhoto(draft.photo,++lookup),'on'),draft.productId?'':btn('Описание по фото',helpPhoto,'on')):'')+'</div>':'')
  main.classList.toggle('shopping38',buying)
  main.innerHTML=switchBar()+'<header>'+head+'</header><div id="draft-status" role="alert" '+(draftWriteFailed?'':'hidden')+'><p>Черновик закупки не сохранён. Проверьте место.</p>'+btn('Повторить',persist,'on')+'</div>'+hint()+'<div id="results">'+results()+'</div>'+(buying?rows.map(planRow).join('')||(visible().length?'<section class="empty">Пока ничего не нужно покупать</section>':'<section class="empty">'+icon('bag')+'<h3>Добавьте первый товар</h3><p>Например, вы купили 10 пачек молока по 9 и продаёте по 12.</p>'+btn('Ввести товар',()=>$('#search').focus(),'on')+'</section>'):'')+
    '<footer>'+panel()+'<nav class="row">'+btn(icon('goods')+'Товары',()=>tab(false),buying?'':'on')+btn(icon('bag')+'Закупки'+(rows.length?' · '+rows.length:''),()=>tab(true),buying?'on':'')+'</nav></footer>'
  if(buying&&main.clientWidth<=370)$('#search').placeholder='Найти / добавить'
  const enabled=()=>{
    if(selected.size)return
    $('#reset').hidden=buying?!Object.values(draft).some(Boolean):!(query||matches)
    if(buying)$('.compose38 .go').disabled=!(draft.name?.trim()||draft.photo)
  }
  enabled();requestAnimationFrame(fitGrid)
  main.oninput=({target:t})=>{
    if(t.id==='search'){
      lookup++;catalogLimit=60;matches=null
      if(buying){
        if(draft.productId){
          draft={photo:draft.photo,typed:draft.typed,...draft.typed}
          for(const k of ['a','b','s'])$('#'+k+'d').value=draft[k]??''
        }
        draft.name=t.value;delete draft.new;persist()
      }else {query=t.value;$('#reset').hidden=!query}
      updateResults(results())
    }else if(/^[abs](d|[0-9]+)$/.test(t.id)){
      const i=t.id.slice(1)
      if(i==='d'){draft[t.id[0]]=t.value;draft.typed={...draft.typed,[t.id[0]]:t.value}}
      else{
        const r=rows[i];edits.set(rid(r),{...values(r),[t.id[0]]:t.value});$('#save'+i).hidden=false
      }
      persist()
    }
    enabled();requestAnimationFrame(fitGrid)
  }
}
let hold,start,held=false
main.addEventListener('click',e=>{if(held&&e.detail){held=false;e.stopPropagation()}},true)
main.onpointerdown=e=>{
  held=false;start=e;clearTimeout(hold)
  const a=e.target.closest('article')
  if(a&&!lines.length&&!selected.size&&e.button===0&&e.isPrimary&&!e.target.closest('.step'))hold=setTimeout(()=>{held=true;toggle(product(a.dataset.id))},450)
}
main.onpointerup=main.onpointerleave=main.onpointercancel=()=>clearTimeout(hold)
main.onpointermove=e=>{if(start&&Math.hypot(start.clientX-e.clientX,start.clientY-e.clientY)>9)clearTimeout(hold)}
main.oncontextmenu=e=>{if(e.target.closest('article'))e.preventDefault()}
import {dayReport,stockReport,historyDays} from './src/report.mjs'
import {encodeBackup,decodeBackup} from './src/backup.mjs'

async function backup(){
  if(!await persist())throw Error('Черновик закупки не сохранён. Проверьте место.')
  const text=await encodeBackup(await db.archive(),profile.actor)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  a.download='sellp-'+today()+'-'+state.seq+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function restoreFile(){
  const f=document.createElement('input')
  f.type='file';f.accept='.json,application/json'
  f.onchange=()=>run(async()=>{
    if(!f.files.length)return
    let copy
    try{copy=await decodeBackup(await f.files[0].text())}
    catch{throw Error('Не удалось проверить копию. Данные не изменены.')}
    const {actor,data,shop:restored}=copy
    check(!restored.demo&&!String(data.meta.owner).startsWith('demo:'),'Учебная лавка открывается отдельно')
    const {owner,shopId,device,timeZone,seq}=data.meta
    ask('Открыть отдельную копию?','<section>'+esc(actor)+'<p>Операций · '+esc(seq)+'</p>Товаров · '+restored.products.length+'<br>Чеков · '+(restored.receipts?.length??0)+'</section><p>Открывайте только свою выгрузку. Продолжение в копии не изменит исходную лавку. Две версии не объединяются.</p>','Открыть копию',async()=>{
      const next={actor,owner,shopId,device,timeZone,copy:uuid()}
      const target=await openLocal(next)
      try{
        await target.importArchive(data)
        await target.inspect(true)
        if(profile&&!demoMode())localStorage.setItem(key+'.previous',JSON.stringify(profile))
        localStorage.setItem(key,JSON.stringify(next));localStorage.setItem(modeKey,'own')
        location.reload()
      }finally{target.close()}
    })
  })
  f.click()
}
function menu(){
  const previous=!demoMode()&&localStorage.getItem(key+'.previous')
  modal('Меню','<section><b>'+(demoMode()?'Учебная лавка':'Моя лавка')+'</b><small>'+(demoMode()?'Ваши товары и чеки хранятся отдельно.':'Данные на этом устройстве. Перед очисткой браузера сохраните копию.')+'</small>'+shopSwitch()+'</section>'+
    (!demoMode()&&!previous&&shop.products.length?btn('Начать с пустой лавки',()=>ask('Создать пустую лавку?','<p>Ваша текущая лавка сохранится отдельно. Вернуться можно через меню.</p>','Создать',separateEmpty)):'')+
    (!lines.length&&state.undo?.length?btn('Вернуть очищенный чек',()=>cart(state.undo)):'')+
    btn('Вид витрины',()=>modal('Товаров в ряду',row(...[2,3,4].map(n=>btn('<span class="columns">'+('<i></i>'.repeat(n))+'</span>'+n,()=>{localStorage.setItem('tetrad04.cols',n);dialog.close();draw()},Number(localStorage.getItem('tetrad04.cols')||3)===n?'on':'')))+'<p>На узком экране колонок может быть меньше, чтобы цена помещалась целиком.</p>'),'on')+
    btn('Как пользоваться',()=>modal('Как пользоваться','<h3>Продажа</h3><p>Нажмите фото, затем «Продать». Для дробного количества нажмите на число. Название открывает сведения. Для выбора нескольких товаров удерживайте карточку.</p><h3>Закупка</h3><p>В закупках введите название и количество. Нажмите +, отметьте «Купил?» и нажмите «На склад». До приёмки запас не меняется.</p><h3>Возврат</h3><p>В отчёте выберите день, найдите чек по имени или товару, раскройте его и выберите строки для возврата.</p>'))+
    btn('Чеки и возвраты',report,'on')+
    (!demoMode()?btn('Сохранить копию',backup):'')+
    btn(demoMode()?'О приложении':'О приложении и копии',about)+(previous?btn('К предыдущей лавке',()=>ask('Сменить локальную копию?','<p>Текущая останется на устройстве отдельно.</p>','Переключить',()=>{
      localStorage.setItem(key+'.previous',JSON.stringify(profile));localStorage.setItem(key,previous);location.reload()
    })):''))
  dialog.className='menu38'
}
function about(){
  modal('О приложении','<b>Sellp · Учёт лавки</b><p>Пробная версия. Для проверки используйте вымышленные данные. Фото сравниваются на устройстве.</p>'+
    (demoMode()?'<p>Учебные чеки и закупки хранятся отдельно.</p>':
    '<p>Копия содержит товары, фотографии, операции, открытый чек и ввод закупки. Файл не зашифрован.</p>'+btn('Скачать копию',backup,'go')+btn('Открыть копию',restoreFile,'on'))+
    btn('Конфиденциальность',()=>modal('Конфиденциальность','<p>В этой сборке товары, фотографии и чеки остаются в браузере устройства. Учебная лавка хранится отдельно. Сравнение фото и доступные подсказки выполняются локально. Для доступа к сайту используется авторизация хостинга.</p><p>Очистка данных сайта удалит локальные записи. Сохраните копию своей лавки заранее. Копия не зашифрована.</p>'+back('О приложении',about)))+
    btn('Условия использования',()=>modal('Условия использования','<p>Sellp · пробная сборка для проверки на вымышленных данных. Чек служит для внутреннего учёта. Перед проведением операции проверяйте количество и цены. Общий доступ и резервирование в Google Drive пока выключены.</p>'+back('О приложении',about)))+
    '<small id="offline">Проверяем работу без сети…</small>')
  const el=$('#offline')
  if(location.protocol!=='file:'&&'serviceWorker' in navigator)navigator.serviceWorker.getRegistration().then(r=>{el.textContent=r?.active&&navigator.serviceWorker.controller?'Можно открыть без сети':'Запуск без сети пока не проверен'}).catch(()=>el.textContent='Запуск без сети пока не проверен')
  else el.textContent='Запуск без сети пока не проверен'
}
const time=x=>esc(x.actor)+' · '+new Date(x.at).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',timeZone:profile.timeZone})
const back=(label,fn)=>btn('← '+label,fn,'back')
const pair=(title,value)=>'<div class="pair"><span>'+title+'</span><b>'+value+'</b></div>'
const receipts=()=>shop.receipts??[]
const receiptNo=r=>receipts().indexOf(r)+1
const dateLabel=day=>esc(new Date(day+'T12:00:00Z').toLocaleDateString(locale,{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'}))
function refund(r){
  const items=r.lines.map(l=>({...l,left:refundQuote(shop,r.id,l.lineId)})).filter(l=>l.left>0n)
  const fill=()=>items.forEach((l,i)=>$('#part'+i).value=q(l.left))
  ask('Вернуть товар',back('Чек № '+receiptNo(r),()=>dayView(r.day,r.id))+btn('Весь остаток чека',fill,'on')+
    items.map((l,i)=>'<section><b>'+name(l)+'</b><small>Возвращено '+q(l.amount-l.left)+' · доступно '+q(l.left)+'</small>'+field('part'+i,'Вернуть',items.length===1?q(l.left):'')+'</section>').join(''),'Проверить сумму',()=>{
      const selected=items.map((l,i)=>({lineId:l.lineId,amount:qty(val('part'+i)||'0')})).filter(x=>x.amount)
      check(selected.length,'Введите количество для возврата')
      const parts=selected.map(x=>refundQuote(shop,r.id,x.lineId,x.amount))
      const paid=sum(parts,x=>x.refund)
      ask('Возврат · '+money(paid),parts.map(x=>pair(name(x)+' × '+q(x.amount),money(x.refund))).join(''),'Вернуть '+money(paid),async()=>{
        await commit('refundMany',{receiptId:r.id,items:parts.map(({lineId,amount,refund})=>({lineId,amount,paid:refund}))})
        dayView(r.day,r.id)
      })
    })
}
function summary(d){
  const stock=stockReport(shop)
  return '<section class="income">'+(demoMode()?'<small>Учебная лавка</small>':'')+'<small>'+(d.missing.length?'Прибыль по товарам с известной ценой':d.profit<0n?'Убыток сегодня':'Сегодня заработали')+'</small><b>'+money(d.profit)+'</b><small>До прочих расходов</small></section><section class="summary">'+
    '<details><summary>'+pair('Выручка',money(d.revenue))+'</summary>Продажи '+money(d.turnover)+' − возвраты '+money(d.paid)+'</details>'+
    '<details><summary>'+pair('Себестоимость'+(d.missing.length?' · частично':''),money(d.cost))+'</summary>Стоимость проданных товаров за вычетом возвращённых. Списания отдельно · '+money(d.loss)+(d.unknownLoss?' (частично)':'')+'</details>'+
    '<details><summary>'+pair('Запас по цене продажи',money(stock.retail))+pair('По закупочной цене',money(stock.value))+(stock.missing.length?'<small>Только известные цены</small>':'')+'</summary>По цене продажи. В закупке · '+money(stock.value)+'. Только известные цены.'+stock.missing.map(p=>'<p>'+name(p)+' · '+(p.value==null?'нет стоимости ':'')+(p.sell==null?'нет цены продажи':'')+'</p>').join('')+'</details>'+
    '<details><summary>'+pair(d.missing.length?'Почему прибыль неполная?':'Как посчитали прибыль?','')+'</summary>Выручка минус себестоимость по строкам с известной стоимостью.'+d.missing.map(l=>'<p>'+name(l)+' · стоимость неизвестна</p>').join('')+'</details></section>'
}
function dayView(day,id){
  const d=dayReport(shop,day)
  const scroll=dialog.classList.contains('report38')?dialog.scrollTop:0
  modal(dateLabel(day),pair('Продаж · '+d.receipts.length+'     Возвратов · '+d.refunds,money(d.revenue))+
    pair(d.missing.length?'Прибыль неполная':'Валовая прибыль',money(d.profit))+
    row(input('filter','Поиск чеков','',false),btn('×',()=>{$('#filter').value='';$('#filter').dispatchEvent(new Event('input'));$('#filter').focus()},'icon','Очистить поиск чеков'))+d.receipts.map(r=>{
      const can=r.lines.some(l=>refundQuote(shop,r.id,l.lineId)>0n)
      return '<details name="checks" class="check" '+(r.id===id?'open':'')+'><summary>№ '+receiptNo(r)+' · '+time(r)+' <b>'+money(r.revenue)+'</b></summary>'+
        r.lines.map(l=>'<section>'+name(l)+' · '+q(l.amount)+' × '+money(l.sell)+' = '+money(l.revenue)+
        '<small>Можно вернуть · '+q(refundQuote(shop,r.id,l.lineId))+'</small>'+
        (shop.returns??[]).filter(x=>x.lineId===l.lineId).map(x=>'<small>'+dateLabel(x.day)+' · возвращено '+q(x.amount)+' на '+money(x.paid)+'</small>').join('')+'</section>').join('')+
        (can?btn('Вернуть товар или весь чек',()=>refund(r),'on'):'<p>Возвращено полностью</p>')+'</details>'
    }).join('')+'<p id="none" '+(d.receipts.length?'hidden':'')+'>Пока нет чеков</p>'+
    (d.returns.length?'<h3>Возвраты</h3>':'')+d.returns.map(x=>{
      const r=receipts().find(r=>r.id===x.receiptId)
      return btn(name(x)+' · '+money(x.paid)+' → № '+receiptNo(r)+' от '+dateLabel(r.day),()=>dayView(r.day,r.id),'on')
    }).join(''))
  $('#filter').oninput=e=>{
    for(const el of dialog.querySelectorAll('.check'))el.hidden=!norm(el.textContent).includes(norm(e.target.value))
    $('#none').hidden=!!dialog.querySelector('.check:not([hidden])');$('#none').textContent='Ничего не найдено'
  }
  dialog.className='day38'
  dialog.querySelector('.row').insertAdjacentHTML('afterbegin',btn('←',()=>{report();dialog.scrollTop=scroll},'icon','Назад к отчёту'))
  dialog.querySelector('.check[open]')?.scrollIntoView({block:'nearest'})
}
function deliveries(){
  const items=(shop.incoming??[]).slice().reverse()
  modal('Пополнения склада',back('Отчёт',report)+([...new Set(items.map(x=>x.day))].map(day=>
    '<details><summary>'+dateLabel(day)+'</summary>'+items.filter(x=>x.day===day).map(x=>'<section>'+pair(time(x),x.sum==null?'Сумма неполная':money(x.sum))+x.lines.map(l=>'<p>'+name(l)+' · '+q(l.amount)+' × '+money(l.buy)+' = '+money(l.sum)+'</p>').join('')+'</section>').join('')+'</details>').join('')||'<p>Поступлений пока нет</p>'))
}
function report(){
  const now=today(),d=dayReport(shop,now)
  const days=historyDays(shop,now)
  modal('Отчёт','<small>Сегодня · '+dateLabel(now)+'</small>'+summary(d)+'<h3>Чеки</h3>'+
    days.map(x=>{
      return btn(pair(dateLabel(x.day),money(x.revenue))+'<small>Продаж · '+x.receipts+'   Возвратов · '+x.refunds+'</small>',()=>dayView(x.day),'day')
    }).join('')+'<details><summary>Популярные товары</summary>'+(d.popular.slice(0,5).map(p=>pair(name(p),money(p.revenue))).join('')||'<p>Сегодня продаж пока нет</p>')+'</details>'+btn('Пополнения склада',deliveries,'on'))
  dialog.className='report38'
  dialog.querySelector('.row').insertAdjacentHTML('afterbegin',btn('←',()=>dialog.close(),'icon','Назад к товарам'))
}
try{
  const url=new URL(location.href)
  const requestedDemo=url.searchParams.get('demo')==='1'
  const demo=requestedDemo||localStorage.getItem(modeKey)==='demo'||!ownExists()
  const raw=localStorage.getItem(demo?demoKey:key)
  profile=raw?JSON.parse(raw):await newProfile(demo)
  check(Boolean(profile.demo)===demo,'Проверьте выбранную лавку')
  db=await openLocal(profile)
  const saved=await db.shopping()
  if(saved){draft=saved.draft;for(const [k,v] of saved.edits)edits.set(k,v)}
  await load(true)
  if(requestedDemo){
    url.searchParams.delete('demo')
    history.replaceState(history.state,'',url)
  }
  if(draft.photo){hasModel=await available();if(hasModel)draw()}
  if(!demo&&!shop.products.length)tab(true)
  if(sessionStorage.getItem('sellp.tab')===profile.shopId){sessionStorage.removeItem('sellp.tab');tab(true)}
  if(!demo&&navigator.storage?.persisted){
    navigator.storage.persisted().then(is=>{if(!is)navigator.storage.persist?.().catch(()=>{})}).catch(()=>{})
  }
}catch(e){
  if(!profile)intro()
  else {
    main.textContent='Не удалось открыть лавку. '+errorText(e.message)
    main.insertAdjacentHTML('beforeend',shopSwitch()+(demoMode()?'':btn('Открыть резервную копию',restoreFile,'on')))
  }
}
function fitGrid(){
  const available=main.clientWidth-16
  const root=parseFloat(getComputedStyle(document.documentElement).fontSize)
  const digits=maxDigits
  const min=Math.max(116,root*7.25,root*(digits*.72+2.9))
  const preferred=Number(localStorage.getItem('tetrad04.cols')||3)
  const count=Math.max(1,Math.min(preferred,Math.floor((available+6)/(min+6))))
  main.style.setProperty('--fit',String(count))
  main.style.setProperty('--bottom',($('footer')?.offsetHeight??0)+'px')
}
new ResizeObserver(fitGrid).observe(main)
if(location.protocol!=='file:'&&'serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',e=>{
    if(e.data?.type==='cacheFailure')toast('Не удалось сохранить оболочку для запуска без сети')
  })
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>toast('Не удалось сохранить оболочку для запуска без сети'))
}
