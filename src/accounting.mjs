// Internally quantities are thousandths, prices and values are hundredths.
export function check(ok, reason) {
  if (!ok) throw new Error(reason)
}

function units(value, digits, limit) {
  const s = String(value).trim().replace(',', '.')
  check(/^\d+(\.\d+)?$/.test(s), 'Введите неотрицательное число')
  const [whole, frac=''] = s.split('.')
  check(frac.length <= digits, 'Допустимо знаков после запятой — '+digits)
  const n = BigInt(whole + frac.padEnd(digits,'0'))
  check(n <= limit, 'Превышен предел поля')
  return n
}
export const qty = v => units(v,3,999999999n)
export const price = v => v == null || String(v).trim()==='' ? null : units(v,2,99999999999n)
export function round(n,d) {
  check(n>=0n && d>0n,'Неверная доля')
  return (2n*n+d)/(2n*d)
}
export const total = (q,p) => p===null ? null : round(q*p,1000n)
export function suggestion({balance,target}) {
  const rank = balance<=0n ? 0 : balance*100n<target*30n ? 1 : 2
  return {rank, amount: target>balance && target>0n ? target-balance : null}
}
export function receive(item,q,buy,sell) {
  check(q>0n && q<=999999999n,'Укажите количество')
  const balance=item.balance+q
  const stocked=balance<=0n ? 0n : balance<q ? balance : q
  const cost=total(stocked,buy)
  const value=stocked===0n ? 0n : item.value===null || cost===null ? null : item.value+cost
  return {...item,balance,value,lastBuy:buy,sell,target:item.target||q}
}
export function sale(item,q,confirmedZero=false) {
  check(q>0n && q<=item.balance && q<=999999999n,'Проверьте остаток')
  check(item.sell!==null && (item.sell!==0n || confirmedZero),'Проверьте цену')
  const revenue=total(q,item.sell)
  const cost=item.value===null ? null : round(item.value*q,item.balance)
  return {revenue,cost,profit:cost===null?null:revenue-cost,
    item:{...item,balance:item.balance-q,value:q===item.balance?0n:cost===null?null:item.value-cost}}
}
export function refundPart(sum,original,returned,q) {
  check(q>0n && returned>=0n && returned+q<=original,'Возврат сверх продажи')
  return sum===null?null:round(sum*(returned+q),original)-round(sum*returned,original)
}
