import {price,qty,check,total} from './src/accounting.mjs'
import {list,review} from './src/purchases.mjs'
import {refundQuote} from './src/operations.mjs'
import {openLocal} from './src/storage.mjs'
import {compressImageFile} from './image.mjs'
import {matchProductsLocally} from './visualMatch.mjs'

const $=s=>document.querySelector(s),main=$('main'),dialog=$('dialog'),note=$('aside')
const uuid=()=>crypto.randomUUID(),esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const num=(n,d=2)=>n==null?'':(n<0n?'-':'')+String(n<0n?-n:n).padStart(d+1,'0').replace(new RegExp('(.{'+d+'})$'),',$1').replace(/,?0+$/,'')
const q=n=>num(n,3),money=n=>n==null?'не указана':num(n)
const icons={report:'M4 20V10 M12 20V4 M20 20V14',goods:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',bag:'M4 8h16l2 13H2z M8 10V6a4 4 0 0 1 8 0v4',camera:'M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[k]+'"/></svg>'
let actions=[],busy=false,db,state,shop,lines,rows,profile,buying=false,selected=new Set(),query='',matches=null,draft={},undoCart,timer
const btn=(label,fn,cls='',title='')=>'<button type="button" class="'+cls+'" '+(title?'aria-label="'+esc(title)+'"':'')+' data-act="'+(actions.push(fn)-1)+'">'+label+'</button>'
const row=(...cells)=>'<div class="row">'+cells.join('')+'</div>'
const input=(id,title,v='',numeric=true)=>'<input id="'+id+'" placeholder="'+title+'" aria-label="'+title+'" value="'+esc(v)+'" '+(numeric?'inputmode="decimal"':'')+'>'
const field=(...args)=>'<label>'+args[1]+input(...args)+'</label>'
const val=id=>$('#'+id).value.trim()
const photo=s=>s?'<img src="'+esc(s)+'" alt="">':icon('bag')
const name=p=>esc(p.name||'Без названия')
const product=id=>shop.products.find(p=>p.id===id)
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:profile.timeZone}).format(new Date())
const sum=(a,f)=>a.reduce((t,x)=>t+f(x),0n)
function toast(msg,undo){
  clearTimeout(timer);note.hidden=false;note.textContent=msg
  if(undo) note.insertAdjacentHTML('beforeend',btn('Вернуть',undo))
  timer=setTimeout(()=>note.hidden=true,undo?7500:2800)
}
function modal(title,html){
  dialog.innerHTML=row('<h2 class="wide">'+title+'</h2>',btn('×',()=>dialog.close(),'icon','Закрыть'))+html+'<div id="err" role="alert"></div>'
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
function ask(title,body,action,fn){
  modal(title,body+btn(action,fn,'go')+btn('Отмена',()=>dialog.close()))
}
async function run(fn){
  if(busy||!fn)return
  busy=true
  try{await fn()}catch(e){
    const msg=e.name==='QuotaExceededError'?'Не сохранено. Освободите место':e.message
    if(dialog.open)$('#err').textContent=msg
    else toast(msg)
  }finally{busy=false}
}
document.onclick=e=>{const b=e.target.closest('[data-act]');if(b)run(actions[b.dataset.act])}
async function load(verify=false){
  state=await db.inspect(verify);shop=state.shop;lines=state.cart?.lines??[]
  rows=list(shop,today());dialog.close();draw()
}
async function commit(type,data,id=uuid()){
  const {actor,device,owner,shopId}=profile
  await db.commit({id,actor,device,owner,shopId,type,at:new Date().toISOString(),...data})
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
const key='tetrad04.profile'
async function create(seed){
  check(!localStorage.getItem(key),'Лавка уже открыта. Обновите страницу')
  profile={actor:val('actor')||'Продавец',owner:uuid(),shopId:uuid(),device:uuid(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}
  db=await openLocal(profile)
  await db.initialize({schema:3,owner:profile.owner,shopId:profile.shopId,products:seed?await starter():[],plans:[],history:[],issues:[],unknownCosts:0})
  localStorage.setItem(key,JSON.stringify(profile));await load(true)
}
function intro(){
  main.innerHTML='<section class="intro">'+icon('goods')+'<small>СБОРКА 04 · НА ЭТОМ УСТРОЙСТВЕ</small><h2>Тетрадь продавца</h2><p>Создайте отдельную лавку для проверки продаж и закупок. Чеки и остатки сохраняются в этом браузере. Google Диск ещё не подключён.</p>'+field('actor','Ваше имя','',false)+btn('Начать с 9 тестовыми товарами',()=>create(true),'go')+btn('Создать пустую лавку',()=>create(false),'on')+'<small>Не вводите реальные данные. Очистка данных сайта удалит лавку.</small></section>'
}
async function cart(next){
  await db.editDraft(state.cart?.id??uuid(),next,state.cart?.revision??0)
  undoCart=null;await load()
}
const line=p=>lines.find(l=>l.productId===p.id)
async function change(p,amount){
  if(p.sell==null)return details(p)
  check(amount>=0n && amount<=p.balance,'В наличии '+q(p.balance))
  const next=lines.filter(x=>x.productId!==p.id)
  if(amount)next.push({productId:p.id,amount,sell:p.sell})
  await cart(next)
}
function quantity(p){
  ask(name(p),'<p>В наличии '+q(p.balance)+'</p>'+field('amount','Количество',q(line(p)?.amount??p.balance)),'Применить',()=>change(p,qty(val('amount'))))
  $('#amount').select()
}
function step(p){
  const a=line(p)?.amount??0n
  return '<div class="row step">'+btn('−',()=>change(p,a>1000n?a-1000n:0n))+btn(q(a),()=>quantity(p),'wide')+btn('+',()=>change(p,a+1000n))+'</div>'
}
const due=()=>sum(lines,l=>total(l.amount,l.sell))
function receipt(){
  modal('Текущий чек',lines.map(l=>{
    const p=product(l.productId)
    return '<section>'+row('<b>'+name(p)+' · '+money(l.sell)+'</b>',btn('×',()=>change(p,0n),'icon'))+row(step(p),'<b>'+money(total(l.amount,l.sell))+'</b>')+(l.sell!==p.sell?btn('Цена изменилась · обновить',()=>change(p,l.amount),'on'):'')+'</section>'
  }).join('')+btn('Продать · '+money(due()),()=>sell(),'go'))
}
async function sell(zero=false){
  if(!zero&&lines.some(l=>!l.sell))return ask('Есть нулевая цена','<p>Передать эти товары бесплатно?</p>','Подтвердить',()=>sell(true))
  const amount=due()
  await commit('sale',{revision:state.cart.revision,confirmZero:zero},state.cart.id)
  query='';matches=null;draw();toast('Чек сохранён · '+money(amount))
}
function toggle(p){
  if(selected.has(p.id))selected.delete(p.id);else selected.add(p.id)
  draw()
}
function card(p){
  const a=line(p)?.amount??0n
  const add=()=>selected.size?toggle(p):!p.balance?details(p):a+1000n>p.balance&&a<p.balance?quantity(p):change(p,a+1000n)
  const badge=p.sell==null?'Цена':String(p.sell/100n)+'<sup>'+String(p.sell%100n).padStart(2,'0')+'</sup>'
  return '<article data-id="'+p.id+'" class="'+(selected.has(p.id)||a?'chosen':'')+'">'+btn(photo(p)+'<strong>'+badge+'</strong>',add,'pic',p.name||'Товар')+btn(name(p)+'<small>'+(!p.balance?'Нет в наличии':q(p.balance)+' шт.')+'</small>',()=>selected.size?toggle(p):details(p),'name')+(a&&!selected.size?step(p):'')+'</article>'
}
function capture(fn){
  const f=document.createElement('input');f.type='file';f.accept='image/*'
  f.onchange=()=>run(async()=>{if(f.files[0])await fn((await compressImageFile(f.files[0])).dataUrl)})
  f.click()
}
function details(p){
  const {id:productId}=p
  let image=p.photo
  modal('Сведения',row(btn(photo(image),()=>capture(s=>{image=s;$('#img button').innerHTML=photo(s)}),'icon'),' <small>'+(p.lastBuyAt?'Последняя закупка · '+money(p.lastBuy)+' · '+new Date(p.lastBuyAt).toLocaleDateString('ru'):'Ещё не закупали · цена '+money(p.lastBuy))+'</small>').replace('class="row"','id="img" class="row"')+
    field('title','Название',p.name,false)+field('desc','Описание',p.description,false)+row(field('price','Цена продажи',num(p.sell)),field('target','Запас',q(p.target)))+
    btn('Сохранить',()=>commit('edit',{productId,name:val('title'),photo:image,description:val('desc'),target:qty(val('target')),sell:price(val('price'))}),'go')+
    btn('Исправить остаток · '+q(p.balance),()=>ask('Пересчёт','<p>Было '+q(p.balance)+'</p>'+field('fact','По факту',q(p.balance))+field('cost','Цена добавленных единиц'),'Записать разницу',()=>commit('correct',{productId,before:p.balance,amount:qty(val('fact')),buy:price(val('cost'))})))+
    btn('В закупки',()=>send([p]),'on')+btn('Выделить',()=>{dialog.close();toggle(p)}))
}
async function send(items){
  await commit('batchPlan',{items:items.map(p=>({id:p.id,planId:uuid()}))});toast('В списке закупок')
}
function batch(hide){
  const chosen=[...selected].map(product)
  ask(hide?'Удалить пустые карточки?':'Снять весь остаток?',chosen.map(p=>'<p>'+name(p)+' · '+q(p.balance)+'</p>').join(''),hide?'Удалить':'Снять',async()=>{
    const original=await commit(hide?'hide':'removeStock',{items:chosen.map(({id,balance})=>({id,balance}))})
    if(!hide)toast('Снято со склада',()=>commit('undoStock',{original}))
  })
}
const norm=s=>s.toLowerCase().replaceAll('ё','е').trim()
const visible=()=>shop.products.filter(p=>!p.hidden)
function found(s){
  if(matches)return matches.map(x=>product(x.productId)).filter(p=>p&&!p.hidden)
  const words=norm(s).split(/\s+/)
  return visible().filter(p=>words.every(w=>norm([p.name,p.description].join(' ')).includes(w)))
    .sort((a,b)=>Number(!a.balance)-Number(!b.balance)||Number(norm(b.name).startsWith(norm(s)))-Number(norm(a.name).startsWith(norm(s))))
}
function results(){
  const s=buying?draft.name||'':query
  const all=found(s)
  if(!buying)return (matches?'<p>Похожие по фото</p>':'')+(all.length?'<div class="grid">'+all.map(card).join('')+'</div>':visible().length?'<p>Ничего не найдено</p>':btn('Добавить товар в закупках',()=>tab(true),'on'))
  if(draft.productId)return btn('Выбран товар · Создать новый',()=>{draft={name:draft.name,photo:draft.photo,new:true};draw()},'on')
  if(draft.new||!s&&!matches)return ''
  return all.slice(0,4).map(p=>btn(name(p)+' · остаток '+q(p.balance)+' · закуп '+money(p.lastBuy),()=>{
    const r=rows.find(x=>x.productId===p.id)
    draft={...draft,name:p.name,productId:p.id,a:draft.a||q(r?.amount),b:draft.b||num(r?.buy??p.lastBuy),s:draft.s||num(r?.sell??p.sell)}
    draw()
  })).join('')
}
const edits=new Map()
const rid=r=>r.productId||r.id
function values(r){
  const p=product(r.productId)
  return edits.get(rid(r))??{a:q(r.amount),b:num(r.buy),s:num(r.sell??p?.sell)}
}
function numbers(v,i){
  return input('a'+i,'Кол-во',v.a)+input('b'+i,'Закуп',v.b)+input('s'+i,'Продажа',v.s)
}
async function save(r,v,marked,info={},fresh=false){
  const p=product(r.productId),amount=v.a?qty(v.a):null
  check(!marked||amount>0n,'Укажите количество')
  await commit('savePlan',{planId:r.id||uuid(),productId:r.productId??null,version:r.version??0,
    name:info.name??p?.name??r.name??'',photo:info.photo??p?.photo??r.photo??'',description:info.description??p?.description??r.description??'',
    amount,buy:price(v.b),sell:price(v.s),marked,automatic:fresh?false:r.automatic??!!p})
  edits.delete(rid(r))
  if(fresh){draft={};matches=null;draw();return toast('Сохранено в закупках')}
  draw()
}
function addPlan(){
  const r=rows.find(x=>draft.productId&&x.productId===draft.productId)||{productId:draft.productId}
  if(!draft.new&&!draft.productId&&draft.name?.trim()&&visible().some(p=>norm(p.name)===norm(draft.name)))
    return ask('Есть товар с таким названием','<p>Выберите знакомый товар из подсказок или создайте отдельную карточку.</p>','Создать новый',()=>{draft.new=true;dialog.close();return addPlan()})
  check(!edits.has(rid(r)),'Сначала сохраните изменения строки')
  return save(r,draft,!!r.marked,draft,true)
}
function planInfo(r){
  const p=product(r.productId)??r
  let s=p.photo
  ask('Товар',row(btn(photo(s),()=>capture(data=>{s=data;$('#preview').innerHTML=photo(s)}),'icon').replace('<button','<button id="preview"'),'<small>Остаток '+q(p.balance??0n)+' · закуп '+money(p.lastBuy)+'</small>')+
    field('title','Название',p.name,false)+field('desc','Описание',p.description,false)+row(numbers(values(r),'x')),'Сохранить',()=>save(r,{a:val('ax'),b:val('bx'),s:val('sx')},!!r.marked,{name:val('title'),description:val('desc'),photo:s}))
}
function dismiss(r){
  const act=async()=>{
    const original=await commit('dismiss',{productId:r.productId??null,planId:r.id??null,version:r.version??0})
    edits.delete(rid(r));toast(r.rank<2?'До завтра':'Убрано из списка',()=>commit('undoDismiss',{original}))
  }
  if(r.marked||!r.productId)return ask('Убрать из закупок?',name(r)+(r.marked?'<p>Отметка будет снята.</p>':'')+(!r.productId?'<p>Запись и фото будут удалены.</p>':''),'Убрать',act)
  return act()
}
function planRow(r,i){
  const p=product(r.productId)
  return '<section class="'+(r.marked?'on':'')+'">'+row('<img class="thumb" alt="" src="'+esc(p?.photo||r.photo||'')+'">','<div class="wide"><b>'+name(r)+'</b><small>'+(p?'Остаток '+q(p.balance)+' · закуп '+money(p.lastBuy):'Новый товар')+'</small></div>',btn('ⓘ',()=>planInfo(r),'icon','Изменить'),btn('×',()=>dismiss(r),'icon','Убрать'))+
    row(numbers(values(r),i),btn(r.marked?'✓ Купил':'Купил?',()=>save(r,values(r),!r.marked),r.marked?'go':'on'))+
    '<div id="save'+i+'" '+(edits.has(rid(r))?'':'hidden')+'>'+btn('Сохранить изменения',()=>save(r,values(r),!!r.marked),'on')+'</div></section>'
}
const marked=()=>shop.plans.filter(r=>r.marked)
const unmark=()=>commit('unmark',{selection:review(shop)})
const manual=()=>shop.plans.filter(r=>!r.marked&&!r.automatic)
function manage(){
  const m=manual()
  modal('Список закупок',(marked().length?btn('Снять все отметки',unmark):'')+(m.length?btn('Убрать ручные позиции',()=>ask('Убрать из списка?',m.map(r=>'<p>'+name(r)+'</p>').join(''),'Убрать',()=>commit('clear',{selection:m.map(({id,version})=>({id,version}))})),'danger'):''))
}
function incoming(confirm=false){
  const m=marked(),missing=m.some(r=>r.buy==null),cost=sum(m,r=>total(r.amount,r.buy)??0n)
  check(!m.some(r=>edits.has(rid(r))),'Сохраните изменения в отмеченных строках')
  if(!confirm||missing)return ask('Куплено · '+m.length,m.map(r=>'<section>'+name(r)+'<p>'+q(r.amount)+' × '+money(r.buy)+' = '+money(total(r.amount,r.buy))+'</p></section>').join('')+'<p>'+(missing?'Сумма неполная':'Итого')+' · '+money(cost)+'</p>',missing?'Принять без полной стоимости':'На склад',accept)
  return accept()
}
async function accept(){
  await commit('accept',{selection:review(shop)});toast('Принято на склад')
}
function tab(next){
  buying=next;selected.clear();matches=null;query='';draw();scrollTo(0,0)
}
function panel(){
  if(selected.size)return row(btn('×',()=>{selected.clear();draw()},'icon'),'<b>Выбрано · '+selected.size+'</b>',btn('В закупки',()=>send([...selected].map(product)),'go'))
  if(buying)return marked().length?row(btn('×',unmark,'icon','Снять отметки'),btn('Куплено · '+marked().length,()=>incoming()),btn('На склад',()=>incoming(true),'go')):''
  return lines.length?row(btn('×',async()=>{const old=lines;await cart([]);undoCart=old;toast('Чек очищен',()=>undoCart&&cart(undoCart))},'icon','Очистить чек'),btn('Чек · '+money(due()),receipt),btn('Продать',()=>sell(),'go')):''
}
function draw(){
  actions=[];note.hidden=true
  main.style.setProperty('--cols',localStorage.getItem('tetrad04.cols')||3)
  const camera=btn(buying&&draft.photo?photo(draft.photo):icon('camera'),()=>capture(async s=>{
    if(buying){draft.photo=s;draw()}
    matches=(await matchProductsLocally(s,visible().map(p=>({...p,imageDataUrl:p.photo,aiDescription:p.description})))).matches
    draw()
  }),'icon','Поиск по фото')
  const clear=btn('×',()=>{if(buying)draft={};matches=null;query='';draw()},'icon','Очистить поиск')
  const head=buying?row('<h1 class="wide">Список закупок</h1>',marked().length||manual().length?btn('•••',manage,'icon','Меню закупок'):'')+
    row(camera,input('search','Найти или добавить товар',draft.name,false),clear)+row(numbers(draft,'d'),btn('+',addPlan,'go icon','Добавить')):
    selected.size?row(btn('×',()=>{selected.clear();draw()},'icon'),'<b>✓ '+selected.size+'</b>',btn('Снять',()=>batch(false)),btn('Удалить',()=>batch(true),'danger')):
    row(btn(icon('report'),report,'icon on','Отчёт'),'<h1 class="wide">Тетрадь продавца</h1>',btn('•••',menu,'icon','Меню'))+
    row('<span id="reset" class="icon" '+(query||matches?'':'hidden')+'>'+clear+'</span>',input('search','Найти товар',query,false),camera)
  main.innerHTML='<header>'+head+'</header><div id="results">'+results()+'</div>'+(buying?rows.map(planRow).join('')||'<p>В списке пока нет товаров</p>':'')+
    '<footer>'+panel()+'<nav class="row">'+btn(icon('goods')+'Товары',()=>tab(false),buying?'':'on')+btn(icon('bag')+'Закупки · '+rows.length,()=>tab(true),buying?'on':'')+'</nav></footer>'
  main.oninput=({target:t})=>{
    if(t.id==='search'){
      matches=null
      if(buying){draft.name=t.value;delete draft.productId;delete draft.new}else {query=t.value;$('#reset').hidden=!query}
      $('#results').innerHTML=results()
    }else if(/^[abs](d|[0-9]+)$/.test(t.id)){
      const i=t.id.slice(1)
      if(i==='d')draft[t.id[0]]=t.value
      else{
        const r=rows[i];edits.set(rid(r),{...values(r),[t.id[0]]:t.value});$('#save'+i).hidden=false
      }
    }
  }
}
let hold
main.onpointerdown=e=>{
  const a=e.target.closest('article')
  if(a&&!selected.size&&!e.target.closest('.step'))hold=setTimeout(()=>toggle(product(a.dataset.id)),600)
}
main.onpointerup=main.onpointercancel=main.onpointermove=()=>clearTimeout(hold)
main.oncontextmenu=e=>{if(e.target.closest('article'))e.preventDefault()}
function menu(){
  modal('Моя лавка','<section><b>'+esc(profile.actor)+'</b><p>Сборка 04 · на этом устройстве</p>Операций без отправки · '+state.pending.length+'<p>Google Диск и совместный доступ ещё не подключены. При очистке браузера записи пропадут.</p></section><h3>Товаров в ряду</h3>'+row(...[2,3,4].map(n=>btn(n,()=>{localStorage.setItem('tetrad04.cols',n);dialog.close();draw()},Number(localStorage.getItem('tetrad04.cols')||3)===n?'on':'')))+'<h3>Как работать</h3><p>Нажмите фото для продажи, название для сведений. Удерживайте карточку для выбора нескольких товаров.</p><p>В закупках введите название и количество. Нажмите +, отметьте «Купил?» и нажмите «На склад». До приёмки запас не меняется.</p>')
}
const time=x=>esc(x.actor)+' · '+new Date(x.at).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit',timeZone:profile.timeZone})
function refund(r,l){
  const left=refundQuote(shop,r.id,l.lineId)
  ask('Вернуть товар',name(l)+'<p>Уже возвращено '+q(l.amount-left)+'</p>'+field('ret','Количество',q(left)),'Проверить сумму',()=>{
    const amount=qty(val('ret')),receiptId=r.id,lineId=l.lineId
    const paid=refundQuote(shop,receiptId,lineId,amount).refund
    ask('Возврат · '+money(paid),'<p>'+name(l)+' × '+q(amount)+'</p>','Вернуть '+money(paid),async()=>{
      await commit('refund',{receiptId,lineId,amount,paid});report()
    })
  })
}
function report(day=today()){
  const sales=shop.receipts??[],returns=shop.returns??[],supplies=shop.incoming??[]
  const days=[...new Set([today(),...sales.concat(returns,supplies).map(x=>x.day)])].sort().reverse()
  const byDay=x=>x.day===day,rs=sales.filter(byDay).reverse(),back=returns.filter(byDay),all=rs.flatMap(r=>r.lines)
  const revenue=sum(rs,r=>r.revenue)-sum(back,r=>r.refund)
  const profit=sum(all,l=>l.cost==null?0n:l.revenue-l.cost)-sum(back,l=>l.cost==null?0n:l.refund-l.cost)
  const popular=new Map()
  for(const l of all)popular.set(l.productId,(popular.get(l.productId)??0n)+l.revenue)
  modal('Отчёт','<select id="days">'+days.map(d=>'<option '+(d===day?'selected':'')+'>'+d+'</option>').join('')+'</select><section>'+row('<div><small>Выручка</small><h2>'+money(revenue)+'</h2></div>','<div><small>'+(all.concat(back).some(x=>x.cost==null)?'Прибыль неполная':'Валовая прибыль')+'</small><h2>'+money(profit)+'</h2></div>')+'Возвраты · '+money(sum(back,r=>r.refund))+'<p>Стоимость склада · '+money(sum(shop.products,p=>p.value??0n))+(shop.unknownCosts?' · без стоимости '+shop.unknownCosts:'')+'</p></section><h3>Чеки · '+rs.length+'</h3>'+input('filter','Поиск чеков','',false)+
  rs.map(r=>'<details name="checks" class="check"><summary>№ '+(sales.indexOf(r)+1)+' · '+time(r)+' · <b>'+money(r.revenue)+'</b></summary>'+r.lines.map(l=>'<section>'+name(l)+' · '+q(l.amount)+' × '+money(l.sell)+' = '+money(l.revenue)+(refundQuote(shop,r.id,l.lineId)?btn('Вернуть товар',()=>refund(r,l),'on'):'<p>Возвращено</p>')+returns.filter(x=>x.lineId===l.lineId).map(x=>'<small>'+x.day+' · возврат '+q(x.amount)+'</small>').join('')+'</section>').join('')+'</details>').join('')+
  '<p id="none" '+(rs.length?'hidden':'')+'>Пока нет чеков</p>'+back.map(x=>'<p>Возврат · '+name(x)+' · '+money(x.refund)+'</p>').join('')+
  '<h3>Популярные товары</h3>'+[...popular].sort((a,b)=>Number(b[1]-a[1])).slice(0,5).map(([id,n])=>'<p>'+name(product(id))+' · '+money(n)+'</p>').join('')+
  '<h3>Пополнения склада</h3>'+(supplies.filter(byDay).reverse().map(x=>'<details><summary>'+time(x)+' · '+money(x.sum)+'</summary>'+x.lines.map(l=>'<p>'+name(l)+' · '+q(l.amount)+' × '+money(l.buy)+' = '+money(l.sum)+'</p>').join('')+'</details>').join('')||'<p>Поступлений пока нет</p>'))
  $('#days').onchange=e=>report(e.target.value)
  $('#filter').oninput=e=>{
    for(const d of dialog.querySelectorAll('.check'))d.hidden=!norm(d.textContent).includes(norm(e.target.value))
    $('#none').hidden=!!dialog.querySelector('.check:not([hidden])');$('#none').textContent='Ничего не найдено'
  }
}
try{
  profile=JSON.parse(localStorage.getItem(key))
  if(profile){db=await openLocal(profile);await load(true)}else intro()
}catch(e){main.textContent='Не удалось открыть локальную копию. '+e.message}
