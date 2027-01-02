export const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replaceAll('ё','е').replaceAll(',','.').replace(/(\d)\s*(ml|kg|g|l)(?![a-zа-я])/gu,(_,n,u)=>n+({ml:'мл',kg:'кг',g:'г',l:'л'})[u]).replace(/(\d)\s+(?=[а-яa-z])/gu,'$1').replace(/\s+/g,' ').trim()

export function search(products,text){
  const query=norm(text)
  if(!query)return [...products]
  const words=query.split(' ')
  const contains=(value,word)=>word.match(/^\d/)?
    value.split(/[^a-zа-я0-9.]+/u).some(token=>token.startsWith(word)):value.includes(word)
  return products.map(p=>{
    const title=norm(p.name),description=norm(p.description)
    const rank=title===query?3:words.every(w=>contains(title,w))?2:
      words.every(w=>contains(title,w)||contains(description,w))?1:0
    return {p,rank}
  }).filter(x=>x.rank).sort((a,b)=>b.rank-a.rank||Number(a.p.balance<=0n)-Number(b.p.balance<=0n)).map(x=>x.p)
}

// A close match should not be buried among unrelated packages of a similar colour.
export function candidates(ranked){
  const top=ranked[0]
  if(!top)return []
  if(top.confidence==='low')return ranked.slice(0,2)
  return ranked.filter(x=>x.confidence!=='low'&&x.score>=top.score-.09)
}
