import {$,guard,status,onLeave} from './play.mjs'
import {read,save,tone} from './catalog.mjs'
import {integer} from './util.mjs'

const clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
const option=(id,text)=>new Option(text,id)
export function practice({title,example,fields=[],defaultCount=10,countId='question-count',timed=false,build,render,chain=false}){
 const key=document.body.dataset.game+':settings'
 const prefs=read(key,{})
 const controls=[]
 const settings=$('settings')
 for(const [id,label,options,initial] of fields){
  const row=document.createElement('label'),select=document.createElement('select')
  row.textContent=label
  select.id=id
  for(const [value,text] of options)select.add(option(value,text))
  select.value=options.some(([v])=>v===prefs[id])?prefs[id]:initial??options[0][0]
  row.append(select);settings.append(row);controls.push(select)
 }
 const count=$(countId)
 count.value=integer(prefs.count,5,50)??defaultCount
 $('example').textContent=example
 $('description').textContent=title
 let active=false,locked=false,config,questions,step,correct,errors,started,limit,timer,delay,tries,answer
 const elapsed=()=>Math.floor((Date.now()-started)/1000)
 const score=()=>correct*10+(limit?Math.floor(correct*5*Math.max(0,1-elapsed()/limit)):0)
 const pending=()=>active&&(step>0||tries>0||locked||!!$('task').querySelector('input')?.value)
 onLeave(pending)
 function stop(){
  active=false
  clearInterval(timer)
  clearTimeout(delay)
 }
 function setup(){
  stop()
  $('setup').hidden=false;$('round').hidden=$('summary').hidden=true
  status('每轮 5～50 题，可以自己设定。')
 }
 $('settings-btn').onclick=()=>guard(pending(),setup,null,'换设置')
 $('restart-btn').onclick=()=>guard(pending(),start)
 $('again').onclick=()=>start()
 $('change').onclick=setup
 $('start-btn').onclick=start
 count.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();start()}}
 function start(){
  const n=integer(count.value,5,50)
  if(!n){status('请输入 5 到 50 之间的整数。',true);count.focus();return}
  config={count:n}
  for(const c of controls){
   if(![...c.options].some(o=>o.value===c.value))return status('请选择有效的练习设置。',true)
   config[c.id]=c.value
  }
  const items=build(config)
  if(items.length!==n)return status('题目不足，请调整设置。',true)
  save(key,config)
  stop()
  questions=items
  active=true;correct=step=0;errors=[];limit=Number(config['time-limit']||0)
  $('setup').hidden=$('summary').hidden=true;$('round').hidden=false
  started=Date.now()
  if(timed){tick();timer=setInterval(tick,250)}
  load()
 }
 function tick(){
  if(!active)return
  $('timer').textContent=clock(limit?Math.max(0,limit-elapsed()):elapsed())
  if(limit&&elapsed()>=limit)finish('时间到')
 }
 function update(){
  $('progress').textContent='第 '+(step+1)+' / '+questions.length+' 题'
  $('correct').textContent=timed?score()+' 分':'答对 '+correct+' 题'
  $('bar').style.width=(step+(locked?1:0))*100/questions.length+'%'
 }
 function load(){
  locked=false;tries=0
  const index=step,round=questions
  $('next-btn').hidden=true
  $('task').replaceChildren()
  status('')
  update()
  answer=render(questions[step],config,(...args)=>{
   if(round===questions&&step===index)submit(...args)
  })
 }
 function submit(ok,response,button){
  if(!active||locked||button?.disabled)return
  if(limit&&elapsed()>=limit)return finish('时间到')
  tries++
  if(button){button.disabled=true;button.classList.add(ok?'good':'bad')}
  if(chain&&!ok&&tries===1)return status('看清最后一个字，还有一次机会。',true)
  locked=true
  if(ok)correct++
  else errors.push(answer.label+'　你答了 '+response+'，正确答案是 '+answer.text)
  $('task').querySelectorAll('input,button').forEach(el=>{
   el.disabled=true
   if(el.textContent===answer.text)el.classList.add('good')
  })
  update()
  status(ok?'答对了！':'正确答案是 '+answer.text+'。',!ok)
  if(chain&&!ok)return finish('本次接龙结束')
  const last=step+1===questions.length
  if(last)return finish('练习完成')
  if(ok&&(timed||chain))delay=setTimeout(next,470)
  else $('next-btn').hidden=false
 }
 function next(){
  if(!active||!locked)return
  clearTimeout(delay)
  if(limit&&elapsed()>=limit)return finish('时间到')
  step++;load()
 }
 $('next-btn').onclick=next
 function finish(label){
  stop()
  const done=correct+errors.length
  $('round').hidden=true;$('summary').hidden=false
  $('result-title').textContent=label
  $('result').textContent='答对 '+correct+' / '+questions.length+' 题'+(done<questions.length?' · 未答 '+(questions.length-done)+' 题':'')+(timed?' · '+score()+' 分 · '+clock(elapsed()):'')
  $('errors').replaceChildren()
  for(const line of errors){
   const li=document.createElement('li')
   li.textContent=line;$('errors').append(li)
  }
  status(errors.length?'回顾一下没答对的题吧。':correct===questions.length?'全部答对了！':'再试一次吧。')
  if(correct===questions.length)tone(true)
 }
 setup()
}

export function question(label,text){
 const block=document.createElement('div')
 block.className='problem'
 const head=document.createElement('h2')
 head.textContent=text;block.append(label,head);$('task').append(block)
 return head
}
export function choices(options,correct,submit){
 const group=document.createElement('div')
 group.className='choices'
 for(const value of options){
  const button=document.createElement('button')
  button.textContent=value
  button.onclick=()=>submit(value===correct,value,button)
  group.append(button)
 }
 $('task').append(group)
}
export function entry(id,placeholder,rows,send){
 const line=document.createElement('div')
 line.className='entry'
 const input=document.createElement('input'),submit=document.createElement('button')
 input.id=id;input.autocomplete='off';input.spellcheck=false;input.placeholder=placeholder
 input.setAttribute('aria-label',placeholder)
 input.maxLength=id==='answer-input'?6:60
 input.inputMode=id==='answer-input'?'numeric':'text'
 submit.className='primary';submit.id='submit-btn';submit.textContent='提交'
 submit.onclick=()=>send(input.value.trim())
 input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.repeat&&!e.isComposing){e.preventDefault();submit.click()}
 }
 line.append(input,submit);$('task').append(line)
 const keyboard=document.createElement('div')
 keyboard.className='keypad'
 for(const keys of rows){
  const row=document.createElement('div')
  row.className='key-row'
  for(const k of keys){
   const b=document.createElement('button')
   b.textContent=k
   b.onclick=()=>{
    if(input.disabled)return
    if(k==='删除')input.value=input.value.slice(0,-1)
    else if(k==='清空')input.value=''
    else if(input.value.length<input.maxLength)input.value+=k==='空格'?' ':k
   }
   row.append(b)
  }
  keyboard.append(row)
 }
 $('task').append(keyboard)
 if(window.matchMedia?.('(pointer:fine)').matches)input.focus({preventScroll:true})
}
