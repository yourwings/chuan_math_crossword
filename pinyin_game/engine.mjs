import {words} from './bank.mjs'
import {shuffled} from '../shared/util.mjs'

export function normalize(text){
 return text.toLowerCase().normalize('NFD').replace(/u\u0308/g,'v')
  .replace(/[\u0300\u0301\u0304\u030c]/g,'').replace(/[\s'’]/g,'')
}
export function questions(count,category,previous){
 if(!Number.isInteger(count)||count<5||count>50)return []
 const pool=words.filter(w=>category==='all'||category==='words'&&w.text.length<4||category==='phrases'&&w.text.length>=4)
 const used=new Set(),round=[]
 for(const item of shuffled(pool)){
  const sound=normalize(item.pinyin)
  if(used.has(sound)||(!round.length&&item.text===previous))continue
  used.add(sound)
  const options=[item.text],sounds=new Set([sound])
  // Similar lengths avoid giving away the answer by syllable count.
  for(const other of shuffled(pool.filter(w=>w.text.length===item.text.length))){
   const key=normalize(other.pinyin)
   if(sounds.has(key))continue
   sounds.add(key);options.push(other.text)
   if(options.length===4)break
  }
  if(options.length!==4)continue
  round.push({...item,options:shuffled(options)})
  if(round.length===count)break
 }
 return round
}
