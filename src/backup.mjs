import {digest} from './snapshot.mjs'
import {check} from './accounting.mjs'
import {replay} from './ledger.mjs'
import {canonical} from './records.mjs'

export async function encodeBackup(data,actor){
  const body=JSON.stringify({format:'tetrad-local-1',actor,data},(_,x)=>
    typeof x==='bigint'?{_integer:String(x)}:x)
  return JSON.stringify({body,checksum:await digest(body)})
}
export async function decodeBackup(text){
  const {body,checksum}=JSON.parse(text)
  check(typeof body==='string' && await digest(body)===checksum,'Файл повреждён')
  const {format,actor,data}=JSON.parse(body,(k,v)=>{
    if(v && typeof v==='object' && Object.hasOwn(v,'_integer')){
      check(/^-?[0-9]+$/.test(v._integer),'Ошибка числа')
      return BigInt(v._integer)
    }
    if(k==='photo' && v)check(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(v),'Неизвестный формат фото')
    return v
  })
  check(format==='tetrad-local-1' && typeof actor==='string' && actor.trim(),'Неверный формат')
  const {meta,opening,journal}=data
  check(meta.schema===3 && meta.owner===opening.owner && meta.shopId===opening.shopId &&
    meta.openingHash===await digest(canonical(opening)),'Ошибка начальной копии')
  const shop=replay(opening,journal,meta.seq,meta.device)
  return {data,actor,shop}
}
