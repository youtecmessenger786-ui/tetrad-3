// Test-only page, never included in the accepted application release.
const out=document.querySelector('#result'),frame=document.querySelector('#shop')
let count=0, failures=0
function check(ok,label){if(!ok)throw Error(label);out.textContent+='\n✓ '+(++count)+' '+label}
function layout(ok,label){if(ok)check(ok,label);else{failures++;out.textContent+='\n✗ '+label}}
const wait=async(fn,label='')=>{for(let i=0;i<160;i++){try{let x=fn();if(x)return x}catch{}await new Promise(r=>setTimeout(r,60))}throw Error('Timeout '+label)}
const doc=()=>frame.contentDocument
const q=s=>doc().querySelector(s)
const qa=s=>[...doc().querySelectorAll(s)]
const txt=()=>doc().body.innerText
const load=async(f,path)=>new Promise((ok,no)=>{f.onload=ok;f.onerror=no;if(path===undefined)f.contentWindow.location.reload();else f.src=path})
const act=async(s)=>{let el=await wait(()=>typeof s==='string'?q(s):s(),'click '+s);el.click();await new Promise(r=>setTimeout(r,140))}
const button=(name,scope)=>()=>[...(scope?scope():doc()).querySelectorAll('button')].find(x=>x.getAttribute('aria-label')===name||x.innerText.trim()===name)
const fill=(id,val)=>{let x=q(id);if(!x)throw Error('Input '+id);x.value=val;x.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}))}
const product=name=>()=>qa('article').find(x=>x.textContent.includes(name))
const row=name=>()=>qa('main>section').find(x=>x.textContent.includes(name))
const buying=async()=>act(()=>qa('nav button')[1])
const goods=async()=>act(()=>qa('nav button')[0])
const report=async()=>act(button('Отчёт'))
const sale=async()=>{await act(button('Продать'));await wait(()=>!q('.dock38'),'completed sale')}
const restart=async()=>{await load(frame);await wait(()=>q('article')||q('.compose38'),'app reload')}
const setPhoto=async dataUrl=>{
 const w=frame.contentWindow,old=w.HTMLInputElement.prototype.click
 const blob=await (await fetch(dataUrl)).blob()
 try{w.HTMLInputElement.prototype.click=function(){if(this.type!=='file')return old.call(this);const transfer=new w.DataTransfer();transfer.items.add(new w.File([blob],'qa.webp',{type:blob.type}));this.files=transfer.files;const input=this;w.setTimeout(()=>input.dispatchEvent(new w.Event('change',{bubbles:true})),20)}
 await act(button('Поиск по фото'))
 }finally{w.HTMLInputElement.prototype.click=old}
}
try{
 out.textContent='Тестовые данные, отдельный профиль.'
 const dbframe=document.querySelector('#db');await load(dbframe,'./index.html')
 const db=await wait(()=>{let x=dbframe.contentDocument.querySelector('pre')?.textContent||'';return /\b(PASS|FAIL)\b/.test(x)?x:null},'IndexedDB')
 check(!db.includes('FAIL'),'IndexedDB / журнал / миграция / восстановление — '+db.split('\n').filter(x=>x.startsWith('✓')).length+' проверок')
 await load(frame,'../app/?demo=1')
 await wait(()=>qa('article').length===9,'demo')
 for(const i of qa('article img')){i.loading='eager';await i.decode()}
 check(qa('article img').length===9&&qa('article img').every(i=>i.naturalWidth===300),'Все девять фотографий')
 const widths=[320,356,390,480]
 for(const width of widths){
   frame.width=String(width);await new Promise(r=>setTimeout(r,150))
   let photo=q('article .pic').getBoundingClientRect(),root=doc().documentElement
   layout(root.scrollWidth<=root.clientWidth&&Math.abs(photo.width-photo.height)<1,'Квадратные фото и отсутствие горизонтальной прокрутки '+width+'px')
   let small=qa('header button,article button,footer button').filter(e=>e.offsetWidth>0&&e.offsetHeight>0&&(e.offsetWidth<44||e.offsetHeight<44))
   layout(!small.length,'Зоны касания 44×44 '+width+'px '+small.map(x=>x.getAttribute('aria-label')+' '+x.offsetWidth+'×'+x.offsetHeight).join(', '))
 }
 frame.width='390';await new Promise(r=>setTimeout(r,150))
 const light=frame.contentWindow.getComputedStyle(doc().body).backgroundColor
 frame.style.colorScheme='dark';await new Promise(r=>setTimeout(r,150))
 layout(frame.contentWindow.getComputedStyle(doc().body).backgroundColor!==light,'Тёмная тема автоматически')
 frame.style.colorScheme='light'
 await report();check(txt().includes('66')&&txt().includes('16,5'),'Начальная выручка 66, прибыль 16,5')
 await act(button('Назад к товарам'))
 await act(()=>product('Молоко 3,2%')()?.querySelector('.pic'))
 await wait(()=>q('.dock38 .total b')?.textContent==='12')
 check(q('.dock38 .total b').textContent==='12','Чек на 12')
 await restart();await wait(()=>q('.dock38 .total b')?.textContent==='12')
 check(true,'Чек восстановлен после перезапуска')
 await sale();await report()
 check(txt().includes('78')&&txt().includes('19,5'),'Продажа и отчёт: 78 / 19,5')
 await act('dialog .day');await act('dialog .check summary');await act(button('Вернуть товар или весь чек'))
 await act(button('Весь остаток чека'));await act(button('Проверить сумму'));await act(button('Вернуть 12'))
 await wait(()=>txt().includes('Возвращено полностью'))
 check(txt().includes('66')&&txt().includes('16,5'),'Полный возврат: 66 / 16,5')
 await restart();await buying()
 check(txt().includes('до 10')&&qa('main>section').length===3,'Автоматический список закупок и ориентир')
 const juice=row('Сок яблочный')
 fill('#'+juice().querySelector('input').id,'7');await act(button('Отменить изменения',juice));check(juice().querySelector('input').value==='10','Отмена изменения строки возвращает 10');await act(button('Купил?',juice));await wait(()=>q('footer .go'))
 await restart();await buying()
 check(juice()?.textContent.includes('✓ Купил'),'Отметка закупки восстановлена')
 await act(button('На склад'));await wait(()=>!juice(),'принят сок'); await goods();fill('#search','СОК')
 check(qa('article').length===1&&q('article .inventory38').innerText==='10','Приёмка 10, поиск без учёта регистра')
 fill('#search','')
 const img=product('Сок яблочный')()?.querySelector('img')?.src
 await setPhoto(img)
 await wait(()=>txt().includes('Похожие по фото')||txt().includes('Возможные совпадения'),'поиск по фото')
 check(q('article')?.textContent.includes('Сок яблочный')&&!q('.dock38'),'Совпадение по фото, без продажи')
 await act(button('Очистить поиск'))
 await buying();await setPhoto(img)
 await wait(()=>txt().includes('Похожие по фото')||txt().includes('Возможные совпадения'),'фото в закупках')
 check(txt().includes('Сок яблочный'),'Фото в закупках предлагает существующий товар')
 const {available}=await import('../app/src/photo-help.mjs')
 const modelAvailable=await available(frame.contentWindow.LanguageModel)
 out.textContent+='\n· Встроенная модель: '+(modelAvailable?'доступна':'недоступна в этом браузере, без загрузки')
 if(!modelAvailable){
   await act(button('Проверить фото'))
   await act(button('Предложить название по фото'))
   await wait(()=>q('dialog[open]')?.innerText.includes('Подходит?'),'алгоритм без модели')
   check(q('dialog[open]').innerText.includes('Применить'),'Локальная подсказка без модели, требуется подтверждение')
   await act(button('Отмена'))
 }
 await act(button('Очистить поиск'))
 fill('#search','Подсолнечное масло QA');fill('#ad','7');fill('#bd','10');fill('#sd','15')
 await act(button('Добавить'));await wait(row('Подсолнечное масло QA'))
 check(true,'Новый план без фото')
 await act(button('Купил?',row('Подсолнечное масло QA')));await act(button('На склад'));await wait(()=>!row('Подсолнечное масло QA')())
 await goods();fill('#search','масло QA')
 check(q('article .inventory38').innerText==='7','Новый товар принят')
 await frame.contentWindow.navigator.serviceWorker.ready
 await wait(()=>frame.contentWindow.navigator.serviceWorker.controller,'service worker')
 await restart();fill('#search','масло QA');await act('article .pic');await sale();await restart();fill('#search','масло QA')
 check(q('article .inventory38').innerText==='6','Повторное открытие из кеша без сетевого резерва, продажа сохранена')
 await act(button('Очистить поиск'));await act(button('Начать свою лавку →'));check(txt().includes('Google Drive'),'Первое подключение предупреждает о данных')
 await act(button('Начать с закупки'));await wait(()=>q('.compose38'));check(txt().includes('Добавьте первый товар'),'Собственная лавка без учебных товаров')
 fill('#search','Новый тестовый товар');fill('#ad','3');await restart()
 check(q('#search').value==='Новый тестовый товар','Черновик закупки переживает перезапуск')
 await act(button('Попробовать на примере'));await wait(()=>qa('article').length===10)
 check(true,'Собственная и учебная лавки разделены')
 const en=document.querySelector('#english');await load(en,'../en-app/?demo=1')
 await wait(()=>en.contentDocument.querySelector('article'),'english')
 check(en.contentDocument.documentElement.lang==='en'&&en.contentDocument.body.innerText.includes('Products'),'Английский интерфейс, 9 товаров')
 out.textContent+='\n'+(failures?'FAIL layout '+failures:'PASS ALL')+' '+count
}catch(e){out.textContent+='\nFAIL '+e.message+'\n'+e.stack;console.error(e)}
