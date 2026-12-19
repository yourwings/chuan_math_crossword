import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {games} from '../shared/catalog.mjs'
import {picture} from '../shared/pictures.mjs'
import {levels} from '../go_one_stroke/levels.mjs'
import {key,hint,remaining,starts} from '../go_one_stroke/engine.mjs'
import {blankCount,generate,lines,deduction,check,calc,limits,operators} from '../arithmetic_grid/engine.mjs'
import * as match from '../match_math/engine.mjs'
import * as tangram from '../tangram/engine.mjs'
import * as count from '../count_shapes/engine.mjs'

test('21 个大厅入口、缩略图、共用导航和离线资源都存在',()=>{
 assert.equal(new Set(games.map(g=>g.href)).size,21)
 for(const g of games){
  const html=readFileSync(g.href,'utf8')
  assert.ok(html.includes('data-game="'+g.id+'"'))
  assert.ok(html.includes('../shared/play.css'))
  assert.ok(picture(g.id).includes('<svg'))
  for(const [,file] of html.matchAll(/(?:src|href)="([^"]+\.(?:m?js|css))"/g)){
   if(!file.includes(':'))assert.ok(existsSync(g.id+'/'+file),file)
  }
 }
 const paths=runInNewContext(readFileSync('sw.js','utf8')+'\nCACHE_ASSETS',{self:{addEventListener(){}}})
 for(const path of paths)assert.ok(existsSync(path),path)
})
test('一笔画 100 关从所有允许的起点走到底，逐边检查无重叠、无重复、无遗漏',()=>{
 assert.equal(levels.length,100)
 for(const level of levels){
  const {nodes,edges}=level
  const all=new Set(edges.map(([a,b])=>key(a,b)))
  assert.equal(all.size,edges.length)
  for(const [a,b] of edges){
   assert.notEqual(a,b)
   const {x,y}=nodes[a],dx=nodes[b].x-x,dy=nodes[b].y-y
   for(const p of nodes){
    if(p===nodes[a]||p===nodes[b])continue
    const t=((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy)
    if(t>0&&t<1)assert.ok(Math.hypot(p.x-x-t*dx,p.y-y-t*dy)>=31.99)
   }
  }
  assert.ok(starts(edges).length)
  for(const first of starts(edges)){
   const unused=new Set(all),path=[first]
   for(let i=0;i<edges.length;i++){
    const next=hint(level,path)
    assert.ok(unused.delete(key(path.at(-1),next)))
    path.push(next)
   }
   assert.equal(remaining(level,path).length,0)
  }
 }
 assert.deepEqual(starts([[0,1],[1,2],[2,0],[3,4],[4,5],[5,3]]),[])
 assert.deepEqual(starts([[0,1],[0,2],[0,3]]),[])
})
test('算术格每档 500 题，从提示逐步还原唯一解，并独立验算六条等式',()=>{
 assert.ok(Number.isNaN(calc(2,'−',5)))
 assert.ok(Number.isNaN(calc(7,'÷',3)))
 assert.ok(Number.isNaN(calc(0,'÷',0)))
 for(let d=0;d<limits.length;d++){
  for(let i=0;i<500;i++){
   const {values,blanks,answer}=generate(d)
   assert.equal(blanks.length,blankCount(d))
   assert.ok(answer.includes(operators(d).at(-1)))
   for(const v of answer)if(typeof v==='number')assert.ok(v>=0&&v<=limits[d]&&Number.isInteger(v))
   for(const _ of blanks){
    const h=deduction(values,d)
    assert.ok(h)
    assert.equal(values[h.i],null)
    values[h.i]=h.v
   }
   assert.deepEqual(values,answer)
   for(const l of lines){
    const [a,op,b,c]=l.map(j=>values[j])
    assert.equal(({'+':a+b,'−':a-b,'×':a*b,'÷':a/b})[op],c)
    assert.equal(check(l,values),true)
   }
  }
 }
})
test('数图形 36 关的总数和去重',()=>{
 assert.deepEqual(count.levels.map(l=>l.shapes.length),[3,5,5,6,9,10,14,13,17,15,27,30,8,20,18,16,12,35,40,10,48,36,32,55,19,31,20,63,35,24,78,24,91,44,93,96])
 for(const {shapes} of count.levels)assert.equal(new Set(shapes.map(s=>s.p.slice().sort().join())).size,shapes.length)
})
test('火柴算式 60 关验证最少移动次数和每种正确结果',()=>{
 assert.equal(new Set(match.levels.map(match.format)).size,60)
 let multiple=false
 for(const [i,q] of match.levels.entries()){
  assert.ok(!match.valid(q))
  const initial=match.sticks(q)
  assert.deepEqual(match.decode(initial),q)
  const steps=match.moveLimit(i)
  if(steps===2)assert.equal(match.solutions(initial).length,0)
  const moves=match.solutions(initial,steps)
  assert.ok(moves.length,match.format(q))
  if(moves.length>1)multiple=true
  for(const path of moves){
   const changed=new Set(initial)
   assert.equal(path.length,steps*2)
   for(let j=0;j<path.length;j+=2){
    assert.ok(changed.delete(path[j]));changed.add(path[j+1])
   }
   assert.equal(initial.size,changed.size)
   assert.ok(match.valid(match.decode(changed)))
  }
 }
 assert.ok(multiple)
})
test('七巧板 24 关均能由标准七块旋转或翻面拼成，面积一致且内部不重叠',()=>{
 assert.equal(tangram.levels.length,24)
 // Separating axis test for convex polygons. Touching edges are allowed.
 function separate(a,b){
  return a.some(([x,y],i)=>{
   const [u,v]=a[(i+1)%a.length]
   const project=([p,q])=>p*(y-v)+q*(u-x)
   return Math.max(...a.map(project))<=Math.min(...b.map(project))||
     Math.max(...b.map(project))<=Math.min(...a.map(project))
  })
 }
 for(const [name,tiles] of tangram.levels){
  assert.equal(tiles.length,7)
  tiles.forEach((tile,i)=>{
   const original=tangram.levels[0][1][i]
   assert.ok(tangram.alignment(original,tile),name)
   const area=Math.abs(tile.reduce((sum,[x,y],j)=>{
    const [u,v]=tile[(j+1)%tile.length]
    return sum+x*v-y*u
   },0))/2
   assert.equal(area,[4,4,2,2,1,1,2][i])
   for(const other of tiles.slice(i+1))assert.ok(separate(tile,other)||separate(other,tile),name)
  })
 }
})
