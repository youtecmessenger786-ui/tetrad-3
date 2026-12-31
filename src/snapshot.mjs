// Offline test format. Supply the expected digest separately from the archive.
import {check} from './accounting.mjs'
import {unique} from './records.mjs'
const fields=new Set(['balance','value','target','sell','legacyBuy','legacySell','lastBuy','estimate','amount','buy','sum','revenue','cost','refund','paid','delta','before','after'])
export async function digest(text) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function snapshot(shop) {
  const text=JSON.stringify(shop,(_,v)=>typeof v==='bigint'?v.toString():v)
  return {text,hash:await digest(text)}
}
export async function restore({text,hash},profile) {
  check(await digest(text)===hash,'Повреждён снимок')
  const data=JSON.parse(text)
  check(data.schema===3 && profile.owner && profile.shopId &&
    data.owner===profile.owner && data.shopId===profile.shopId,'Проверьте версию и профиль')
  for(const group of [data.products,data.plans,data.history,data.incoming??[],data.receipts??[]]) unique(group)
  function decode(row) {
    for(const k of fields) if(row[k]!=null) {
      check(typeof row[k]==='string' && (['balance','before','delta'].includes(k)?/^-?\d+$/:/^\d+$/).test(row[k]),'Неверное число')
      row[k]=BigInt(row[k])
    }
  }
  data.products.forEach(decode)
  data.plans.forEach(decode)
  for(const row of [...(data.returns??[]),...(data.corrections??[]),...(data.losses??[]).flatMap(x=>x.lines)]) decode(row)
  for(const entry of [...(data.incoming??[]),...(data.receipts??[])]) {
    decode(entry)
    entry.lines.forEach(decode)
  }
  return data
}
