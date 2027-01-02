export function systemLanguage(languages=globalThis.navigator?.languages?.length?navigator.languages:[globalThis.navigator?.language||'en']){
  return languages.map(s=>s.toLowerCase().split('-')[0]).find(s=>s==='ru'||s==='en')||'en'
}
