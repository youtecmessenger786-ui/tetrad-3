import test from 'node:test'
import assert from 'node:assert/strict'
import {search} from '../src/catalog.mjs'
const water=[{name:'Вода 1,5 л',balance:2n},{name:'Вода 0,5 л',balance:0n},{name:'Вода 1 л',balance:1n}]
test('Объёмы, пробелы и десятичные знаки',()=>{
  assert.deepEqual(search(water,' ВОДА 0.5L '),[water[1]])
  assert.deepEqual(search(water,'1 л'),[water[2]])
})
test('Точное название выше доступного, описание после названия, равные по порядку',()=>{
  const a={name:'Чёрный',balance:0n},b={name:'Чай чёрный',balance:0n},c={name:'Кофе',description:'черный',balance:1n},d={name:'Черный чай',balance:2n}
  assert.deepEqual(search([c,b,d,a],'черный'),[a,d,b,c])
  assert.deepEqual(search(water,'вода'),[water[0],water[2],water[1]])
})
import {candidates} from '../src/catalog.mjs'
test('Фото: близкие варианты, слабые совпадения и пустой каталог',()=>{
  const a={score:.99,confidence:'high'},b={score:.94,confidence:'high'},c={score:.72,confidence:'medium'},d={score:.59,confidence:'low'}
  assert.deepEqual(candidates([a,b,c,d]),[a,b])
  assert.deepEqual(candidates([d]),[d])
  assert.deepEqual(candidates([]),[])
})
