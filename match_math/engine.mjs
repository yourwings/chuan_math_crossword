// Seven-segment digits. Slots 7 and 8 represent the two strokes of "+".
const masks=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
const symbols=['−','+']
const groups=['abcdefg','hi','abcdefg','abcdefg']
export const slots=groups.flatMap((group,i)=>[...group].map(s=>i+s))
export function sticks([a,op,b,c]){
 return new Set([masks[a],op==='+'?'hi':'h',masks[b],masks[c]].flatMap((group,i)=>[...group].map(s=>i+s)))
}
export function decode(set){
 const [a,op,b,c]=groups.map((group,i)=>{
  const text=[...group].filter(s=>set.has(i+s)).join('')
  return (i===1?['h','hi']:masks).indexOf(text)
 })
 if([a,op,b,c].includes(-1))return null
 return [a,symbols[op],b,c]
}
export const valid=q=>!!q&&(q[1]==='+'?q[0]+q[2]:q[0]-q[2])===q[3]
export const format=([a,op,b,c])=>a+' '+op+' '+b+' = '+c
export function solutions(set){
 const moves=[]
 for(const from of set)for(const to of slots){
  if(set.has(to))continue
  const copy=new Set(set)
  copy.delete(from);copy.add(to)
  if(valid(decode(copy)))moves.push([from,to])
 }
 return moves
}
export const levels=[
 '6+2=9','3+3=8','9−7=6','5+1=8','8−1=6','7+1=5','6−4=9','9−5=6',
 '0+3=9','4+6=5','8−3=3','3+5=6','5−3=8','6+3=3','1+6=5','7−8=1',
 '2+3=3','9−6=9','5+3=6','8−6=8'
].map(([a,op,b,,c])=>[+a,op,+b,+c])
