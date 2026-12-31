// Portable equivalents of checkpoint.expand and multiDeviceSync.computePhotoHash
// from 2252115c. Keep the import independent of legacy Drive and localStorage.
import {check} from './accounting.mjs'
export function expand(base,head) {
  check(base.version===1 && head.version===2 && base.deviceId===head.deviceId,'Неверная копия')
  const {base:baseId,...result}=head
  result.version=1
  for(const name of ['products','movements','shoppingNotes']) {
    const rows=new Map(base[name].map(row=>[row.id,row]))
    for(const id of head[name].remove) rows.delete(id)
    for(const row of head[name].put) rows.set(row.id,row)
    result[name]=[...rows.values()]
  }
  return result
}
export function computePhotoHash(data) {
  if(!data || !data.startsWith('data:')) return ''
  let h=0x811c9dc5
  const stride=Math.max(1,Math.floor(data.length/4096))
  for(let i=0;i<data.length;i+=stride) h=Math.imul(h^data.charCodeAt(i),0x01000193)
  return (h>>>0).toString(36)+'_'+data.length.toString(36)
}
