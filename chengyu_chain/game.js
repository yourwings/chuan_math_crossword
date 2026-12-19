import {practice,question,choices} from '../shared/practice.mjs'
import {round} from './engine.mjs'
import {idioms} from './bank.mjs'
let last
practice({
 title:'首尾同字 · 每题两次机会 · '+idioms.length+' 个成语',
 example:'一心一意 → 意气风发',chain:true,countId:'chain-length',
 build({count}){
  const items=round(count,last)
  last=items[0]?.label
  return items
 },
 render(item,config,submit){
  const head=question('哪个成语能接上？',item.label.slice(0,3))
  const mark=document.createElement('mark')
  mark.textContent=item.label[3];head.append(mark)
  choices(item.options,item.text,submit)
  return item
 }
})
