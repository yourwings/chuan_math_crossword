import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { GuessGame, rangeValues } from '../engine.mjs';

test('默认范围包含两端，猜对的那次也计入次数',()=>{
  const a=new GuessGame(1,100,()=>0);assert.equal(a.guess('1').result,'correct');assert.equal(a.attempts,1);
  const b=new GuessGame(1,100,()=>0.99999);assert.equal(b.guess('100').result,'correct');
});
test('大小提示与剩余范围正确，较差的新猜测不能扩大已知范围',()=>{
  const g=new GuessGame(1,100,()=>.41);
  assert.equal(g.guess(20).result,'low');assert.equal(g.low,21);
  assert.equal(g.guess(80).result,'high');assert.equal(g.high,79);
  g.guess(10);g.guess(90);assert.equal(g.low,21);assert.equal(g.high,79);
  g.guess(41);g.guess(43);assert.equal(g.low,42);assert.equal(g.high,42);
  assert.equal(g.guess(42).result,'correct');assert.equal(g.attempts,7);assert.ok(g.won);
  assert.ok(g.guess(42).error);assert.equal(g.attempts,7);
});
test('空值、小数、科学计数法和超范围不计次数；相同数字不同格式也不重复计次',()=>{
  const g=new GuessGame(1,100,()=>.41);
  for(const value of ['',null,'  ','2.5','1e2','-3','101','0','abc','4 2'])assert.ok(g.guess(value).error);
  assert.equal(g.attempts,0);g.guess('２０');assert.ok(g.guess('020').error);assert.equal(g.attempts,1);
});
test('自定义范围和零正确，非法范围被拒绝',()=>{
  assert.deepEqual(rangeValues(' 10 ','２０'),{min:10,max:20});
  for(const range of [[10,1],[1,1],[-1,100],[0,10000],['',20],['2.3',100]])assert.throws(()=>rangeValues(...range));
  const zero=new GuessGame(0,10,()=>0);assert.equal(zero.guess(0).result,'correct');
  const high=new GuessGame(9900,9999,()=>.9999);assert.equal(high.guess(9999).result,'correct');
});

function page() {
  class Element {
    constructor(dataset={}){this.dataset=dataset;this.children=[];this.events={};this.style={};this.hidden=false;this.open=false;this.selectionStart=0;this.selectionEnd=0;this._value='';}
    get value(){return this._value;}set value(v){this._value=String(v);this.selectionStart=this.selectionEnd=this._value.length;}
    setAttribute(k,v){this[k]=v;}addEventListener(k,fn){this.events[k]=fn;}
    append(el){this.children.push(el);}replaceChildren(){this.children=[];}
    focus(){}select(){this.selectionStart=0;this.selectionEnd=this.value.length;}
    setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}
    showModal(){this.open=true;}close(){this.open=false;}
    click(){this.events.click?.({});}submit(){this.events.submit?.({preventDefault(){}});}
  }
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,new Element()]));
  const keys=[...html.matchAll(/data-key="([^"]+)"/g)].map(([,key])=>new Element({key}));
  const presets=[...html.matchAll(/data-max="([^"]+)"/g)].map(([,max])=>new Element({max}));
  const context=vm.createContext({GuessGame:class extends GuessGame{constructor(min,max){super(min,max,()=>.41);}},rangeValues,
    document:{getElementById:id=>nodes.get(id),querySelectorAll:selector=>selector==='[data-key]'?keys:presets,createElement:()=>new Element()}});
  vm.runInContext(readFileSync(new URL('../game.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,''),context);
  return {get:id=>nodes.get(id),key:key=>keys.find(k=>k.dataset.key===key).click(),preset:max=>presets.find(p=>p.dataset.max===max).click(),run:s=>vm.runInContext(s,context)};
}
test('真实页面数字键盘输入、大小提示、次数与历史同步，猜对后再开一局',()=>{
  const p=page();assert.equal(p.get('round-range').textContent,'1～100');
  p.key('6');p.key('0');p.get('guess-form').submit();assert.match(p.get('feedback-title').textContent,/60 猜大了/);assert.equal(p.get('remaining-range').textContent,'1～59');
  p.key('4');p.key('2');p.get('guess-form').submit();assert.equal(p.get('success').hidden,false);assert.equal(p.get('guess-form').hidden,true);assert.equal(p.get('final-count').textContent,2);assert.equal(p.get('history').children.length,2);
  p.get('play-again').click();assert.equal(p.get('success').hidden,true);assert.equal(p.get('history').children.length,0);assert.equal(p.get('attempt-count').textContent,0);
});
test('无效输入不计次，键盘可替换选中的内容，删除和清空有效',()=>{
  const p=page();p.get('guess-input').value='999';p.get('guess-form').submit();assert.equal(p.get('attempt-count').textContent,0);assert.match(p.get('input-error').textContent,/1～100/);
  p.key('4');assert.equal(p.get('guess-input').value,'4');p.key('3');p.key('back');assert.equal(p.get('guess-input').value,'4');p.key('clear');assert.equal(p.get('guess-input').value,'');
});
test('设置取消保留本局，非法范围不重开，预设与自定义范围确认后重置',()=>{
  const p=page();p.get('guess-input').value='20';p.get('guess-form').submit();p.get('settings-button').click();p.preset('10');p.get('cancel-settings').click();assert.equal(p.get('attempt-count').textContent,1);assert.equal(p.get('round-range').textContent,'1～100');
  p.get('settings-button').click();p.get('minimum').value='90';p.get('maximum').value='10';p.get('range-form').submit();assert.ok(p.get('range-error').textContent);assert.equal(p.get('attempt-count').textContent,1);assert.ok(p.get('settings').open);
  p.preset('10');p.get('range-form').submit();assert.equal(p.get('round-range').textContent,'1～10');assert.equal(p.get('attempt-count').textContent,0);assert.equal(p.get('settings').open,false);
  p.get('settings-button').click();p.get('minimum').value='0';p.get('maximum').value='20';p.get('range-form').submit();assert.equal(p.get('round-range').textContent,'0～20');
});
