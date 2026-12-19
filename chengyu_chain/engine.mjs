import {idioms} from './bank.mjs'
import {shuffled} from '../shared/util.mjs'
const byHead=new Map()
for(const word of idioms){
 if(!byHead.has(word[0]))byHead.set(word[0],[])
 byHead.get(word[0]).push(word)
}
// Iteratively remove dead ends. Every interior word must still have a successor.
let viable=new Set(idioms)
while(true){
 const next=new Set([...viable].filter(w=>byHead.get(w[3])?.some(v=>v!==w&&viable.has(v))))
 if(next.size===viable.size)break
 viable=next
}
export function buildChain(count,last){
 if(!Number.isInteger(count)||count<5||count>50)return []
 const used=new Set(),path=[]
 let budget=12000
 function visit(word){
  if(--budget<0)return false
  path.push(word);used.add(word)
  if(path.length===count+1)return true
  for(const next of shuffled(byHead.get(word[3])||[])){
   if(!used.has(next)&&(path.length===count||viable.has(next))&&visit(next))return true
  }
  path.pop();used.delete(word)
  return false
 }
 for(const start of shuffled(viable)){
  if(start!==last&&visit(start))return path
  if(budget<=0)break
 }
 return reserve.slice(0,count+1)
}
// Prevalidated long chain for the bounded search fallback.
const reserve='人命关天 天长地久 久旱逢雨 雨过天青 青山绿水 水落石出 出人头地 地利人和 和盘托出 出其不意 意犹未尽 尽人皆知 知错就改 改头换面 面目一新 新人新事 事关重大 大显身手 手眼通天 天真烂漫 漫不经心 心口如一 一举成名 名满天下 下气怡声 声势浩大 大难临头 头头是道 道听途说 说来话长 长驱直入 入木三分 分毫不差 差强人意 意气风发 发扬光大 大义凛然 然荻读书 书香世家 家给人足 足智多谋 谋定后动 动之以情 情急之下 下马看花 花言巧语 语重心长 长话短说 说一不二 二话不说 说笑自若'.split(' ')
export function round(n,last){
 const chain=buildChain(n,last)
 return chain.slice(1).map((text,i)=>{
  const label=chain[i]
  const others=shuffled(idioms.filter(w=>w!==label&&w[0]!==label[3])).slice(0,3)
  return {label,text,options:shuffled([text,...others])}
 })
}
