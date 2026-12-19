import {practice,choices,question,entry} from '../shared/practice.mjs'
import {status} from '../shared/play.mjs'
import {normalize,questions} from './engine.mjs'
import {words} from './bank.mjs'

let last
practice({
 title:'认读拼写 · '+words.length+' 条词语与短语',example:'森林 · sēn lín',
 fields:[['mode','练习方式',[['write','看汉字写拼音'],['read','看拼音选词语']]],
         ['category','题库',[['all','综合练习'],['words','生活词语'],['phrases','四字词语']]]],
 build:config=>questions(config.count,config.category,last),
 render(item,{mode},submit){
  last=item.text
  if(mode==='read'){
   question('读拼音，选词语',item.pinyin)
   choices(item.options,item.text,submit)
   return {label:item.pinyin,text:item.text}
  }
  question('写拼音，可不标声调，ü 可以用 v',item.text)
  entry('pinyin-input','请输入拼音',['qwertyuiop','asdfghjkl','zxcvbnmü',['空格','删除','清空']],text=>{
   const input=normalize(text)
   if(!/^[a-z]+$/.test(input))return status('请输入拼音字母，不需要声调数字。',true)
   submit(input===normalize(item.pinyin),text)
  })
  return {label:item.text,text:item.pinyin}
 }
})
