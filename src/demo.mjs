import {review} from './purchases.mjs'
import {check} from './accounting.mjs'

// Only used for a newly created practice profile. No access to the owner's database.
export async function seedDemo(db,profile,products,uuid,now=new Date()){
  const {owner,shopId,device}=profile
  check(profile.demo===true && owner.startsWith('demo:') && products.length===9,'Нужна отдельная лавка для примера')
  const at=(days,h,m)=>{
    const d=new Date(now)
    d.setDate(d.getDate()-days)
    d.setHours(h,m,0,0)
    return d.toISOString()
  }
  const opening=products.map((p,i)=>{
    const balance=[0n,0n,3n,12n,24n,6n,7n,8n,10n][i]
    return {...p,balance:balance*1000n,value:balance*p.lastBuy,lastBuyAt:balance?at(3,8,0):null}
  })
  await db.initialize({schema:3,owner,shopId,demo:true,products:opening,plans:[],history:[],issues:[],unknownCosts:0})
  const record=(type,fields,time,actor,id=uuid())=>db.commit({type,owner,shopId,device,actor,id,at:time,...fields})
  const plan=(i,n,marked,time)=>{
    const {id:productId,name,sell,lastBuy}=products[i]
    return record('savePlan',{productId,name,description:'',photo:products[i].photo,planId:uuid(),version:0,
      amount:BigInt(n)*1000n,buy:lastBuy,sell,automatic:false,marked},time,'Фарид')
  }
  await plan(0,6,true,at(1,7,10))
  await plan(1,10,true,at(1,7,14))
  await record('accept',{selection:review((await db.inspect()).shop)},at(1,7,40),'Фарид')
  const sell=async (pairs,time,actor)=>{
    const id=uuid()
    const cart=await db.editDraft(id,pairs.map(([i,n])=>({productId:products[i].id,sell:products[i].sell,amount:BigInt(n)*1000n})),0)
    await record('sale',{revision:cart.revision,confirmZero:false},time,actor,id)
  }
  await sell([[0,2],[1,3],[2,2]],at(1,9,22),'Мадина')
  await sell([[3,1],[4,2],[5,1]],at(1,13,5),'Фарид')
  await sell([[8,1],[6,1],[1,1]],at(1,18,30),'Мадина')
  const midnight=new Date(now);midnight.setHours(0,0,0,0)
  const time=(h,m)=>new Date(Math.min(+now,+midnight+(h*60+m)*60000)).toISOString()
  await sell([[0,2],[1,2]],time(8,15),'Мадина')
  await sell([[2,1],[5,2]],time(10,42),'Фарид')
  await plan(0,8,false,time(11,5))
  await plan(2,10,false,time(11,6))
  await plan(4,12,false,time(11,7))
  return db.inspect(true)
}
