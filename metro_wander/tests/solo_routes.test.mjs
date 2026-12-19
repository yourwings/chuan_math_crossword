import test from 'node:test'
import assert from 'node:assert/strict'
import {getMetroData} from '../metro_data.js'
import {routePlanner} from '../solo_routes.mjs'

for(const city of ['beijing','chengdu']){
 const planner=routePlanner(getMetroData(city))
 function checkHand(game,size){
  assert.ok(game)
  const {from,to,hand}=game
  assert.equal(hand.length,size)
  assert.equal(new Set([from,to,...hand]).size,size+2)
  const path=planner.route(from,to,hand)
  assert.ok(planner.valid(game,path))
  assert.ok(!planner.valid(game,[from,from,...path.slice(1)]))
  return path
 }
 test(city+' 单人三档的手牌均可到达终点，不能跳过换乘',()=>{
  for(const [i,difficulty] of ['easy','medium','hard'].entries()){
   for(let k=0;k<15;k++){
    const game=planner.deal({mode:'solo',difficulty})
    const path=checkHand(game,10)
    assert.ok(path.length>=i+3)
    assert.ok(!planner.valid(game,[game.from,game.to]))
    assert.ok(!planner.valid(game,[game.from,...path.slice(2)]))
   }
  }
 })
 test(city+' 挑战三个牌量都有多条不同的可达路线',()=>{
  for(const count of [15,20,25]){
   for(let k=0;k<20;k++){
    const game=planner.deal({mode:'challenge',count})
    const path=checkHand(game,count)
    const alternate=planner.route(game.from,game.to,game.hand.filter(n=>n!==path[1]))
    assert.ok(planner.valid(game,alternate))
    assert.notDeepEqual(alternate,path)
   }
  }
 })
 test(city+' 自选站点拒绝重名、未知站点，支持直达和跨线',()=>{
  const [start,end]=city==='chengdu'?['天府广场','资阳北站']:['天安门东','定海园']
  const custom=end=>planner.deal({mode:'creator',start,end})
  assert.equal(custom(start),null)
  assert.equal(custom('不存在'),null)
  checkHand(custom(end),15)
  const direct=[...planner.stations.keys()].find(n=>planner.connects(n,start))
  assert.equal(checkHand(custom(direct),15).length,2)
 })
}
