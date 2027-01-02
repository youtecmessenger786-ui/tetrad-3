import {systemLanguage} from './language.mjs'
const language=systemLanguage()
document.documentElement.lang=language
if(language==='en')document.querySelector('main').textContent='Opening shop…'
await import(language==='ru'?'./app.mjs':'./en.mjs')
