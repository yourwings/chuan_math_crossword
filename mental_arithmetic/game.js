import {practice,question,entry} from '../shared/practice.mjs'
import {integer} from '../shared/util.mjs'
import {status} from '../shared/play.mjs'
import {types,generate} from './engine.mjs'

practice({
 title:'选好题型，试试一口气能算对几道',example:'8 ＋ 7 ＝ ？',timed:true,defaultCount:20,
 fields:[['question-type','题目类型',types,'add_sub_20'],['time-limit','时间限制',[['0','不限时'],['60','1 分钟'],['120','2 分钟'],['180','3 分钟'],['300','5 分钟']],'300']],
 build:config=>generate(config['question-type'],config.count),
 render([label,value],config,submit){
  const missing=label.includes('□')
  question(missing?'方框里应该填几？':'算一算',label+(missing?'':' = ?'))
  entry('answer-input','输入答案',['123','456','789',['清空','0','删除']],text=>{
   const answer=integer(text,0,1000)
   if(answer===null)return status('请输入 0～1000 之间的整数。',true)
   submit(answer===value,text)
  })
  return {label,text:String(value)}
 }
})
