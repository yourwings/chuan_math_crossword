import {shuffled} from '../shared/util.mjs'

// In this game any two stations on the same line connect. A state contains
// names, never DOM elements, so the hand and map can use the same rules.
export function routePlanner(data){
 const stations=new Map(data.stations.map(s=>[s.name,s]))
 const names=[...stations.keys()]
 const stops=new Map(data.lines.map(l=>[l.id,names.filter(n=>stations.get(n).lines.includes(l.id))]))
 const common=(a,b)=>a===b?[]:stations.get(a)?.lines.filter(id=>stations.get(b)?.lines.includes(id))??[]
 const connects=(a,b)=>common(a,b).length>0

 // Breadth-first search. Each line needs expanding only once.
 function route(from,to,available){
  if(from===to||!stations.has(from)||!stations.has(to))return null
  const queue=[[from]],visited=new Set([from]),lines=new Set()
  for(const path of queue){
   const last=path.at(-1)
   if(connects(last,to))return [...path,to]
   for(const id of stations.get(last).lines){
    if(lines.has(id))continue
    lines.add(id)
    for(const name of available??stops.get(id)){
     if(visited.has(name)||name===to||!stations.get(name)?.lines.includes(id))continue
     visited.add(name)
     queue.push([...path,name])
    }
   }
  }
  return null
 }
 function deal({mode,difficulty='easy',count=20,start,end}){
  if(!['solo','creator','challenge'].includes(mode)||!['easy','medium','hard'].includes(difficulty))return null
  const challenge=mode==='challenge',custom=mode==='creator'
  const size=challenge?count:custom?15:10
  if(challenge&&![15,20,25].includes(size))return null
  const pool=shuffled(names)
  let from
  const distance=challenge?2:{easy:1,medium:2,hard:3}[difficulty]
  let path,alternate
  // Peripheral stations give the hard tier enough room for transfers.
  const starts=custom?[start]:pool.filter(n=>stations.get(n).lines.length===1)
  const tried=new Set()
  outer:for(from of starts){
   const line=stations.get(from)?.lines[0]
   if(tried.has(line))continue
   tried.add(line)
   for(const to of custom?[end]:pool){
    const candidate=route(from,to)
    if(!candidate||!custom&&candidate.length-2<distance)continue
    if(!custom&&!challenge&&candidate.length-2>distance&&difficulty!=='hard')continue
    if(challenge){
     // A challenge must admit at least two distinct submissions.
     alternate=route(from,to,pool.filter(n=>n!==candidate[1]))
     if(!alternate)continue
    }
    path=candidate
    break outer
   }
  }
  if(!path)return null
  const to=path.at(-1)
  const required=new Set([...path.slice(1,-1),...(alternate?.slice(1,-1)??[])])
  if(required.size>size)return null
  let extras=pool.filter(n=>n!==from&&n!==to&&!required.has(n))
  // On harder boards add plausible interchanges, not just unrelated stops.
  if(challenge||difficulty!=='easy'){
   const relevant=n=>Number(stations.get(n).lines.length>1)+Number(path.some(s=>connects(n,s)))
   const ranked=extras.slice().sort((a,b)=>relevant(b)-relevant(a))
   if(custom&&difficulty==='medium'){
    const first=ranked.slice(0,6)
    extras=[...first,...extras.filter(n=>!first.includes(n))]
   }else extras=ranked
  }
  const hand=shuffled([...required,...extras.slice(0,size-required.size)])
  return {from,to,hand}
 }
 function valid(game,path){
  return Array.isArray(path)&&path[0]===game.from&&path.at(-1)===game.to&&
   new Set(path).size===path.length&&path.slice(1).every((name,i)=>
    (name===game.to||game.hand.includes(name))&&connects(path[i],name))
 }
 return {stations,common,connects,route,deal,valid}
}
