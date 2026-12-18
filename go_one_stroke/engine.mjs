export const key=(a,b)=>a<b?a+':'+b:b+':'+a
export function remaining({edges},path){
 const used=new Set(path.slice(1).map((b,i)=>key(path[i],b)))
 return edges.filter(([a,b])=>!used.has(key(a,b)))
}

// An Euler trail must start at an odd vertex if two exist. All non-isolated
// vertices must still be reachable after each move.
export function starts(edges){
 const adj=new Map()
 for(const [a,b] of edges){
  if(!adj.has(a))adj.set(a,[])
  if(!adj.has(b))adj.set(b,[])
  adj.get(a).push(b)
  adj.get(b).push(a)
 }
 const vertices=[...adj.keys()]
 if(!vertices.length)return []
 const reached=new Set([vertices[0]])
 for(const v of reached)for(const w of adj.get(v))reached.add(w)
 if(reached.size!==vertices.length)return []
 const odd=vertices.filter(v=>adj.get(v).length%2)
 return odd.length===2?odd:odd.length?[]:vertices
}
export function moves(level,path){
 if(!path.length)return starts(level.edges)
 const last=path.at(-1)
 return remaining(level,path).filter(e=>e.includes(last)).map(([a,b])=>a===last?b:a)
}
export function hint(level,path){
 return moves(level,path).find(v=>{
  const rest=remaining(level,[...path,v])
  return !rest.length||starts(rest).includes(v)
 })
}
